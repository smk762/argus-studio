/**
 * The studio server's write proxy for services that take a service token
 * (ADR 0016; argus-cortex ADR-0012).
 *
 * argus-lens, argus-curator, argus-forge and argus-proof refuse a write (any method but
 * GET, HEAD or OPTIONS) without `Authorization: Bearer <token>`. The browser
 * must never hold that token, so it sends those writes to this server under
 * `WRITE_PROXY_PREFIX` (`/api/svc`), and `app/api/svc/[service]/[...path]/route.ts`
 * forwards them with the token added. Reads still go from the browser to each
 * service directly (ADR 0002), except curator's thumbnails: curator takes its
 * token on an image read too, and an `<img>` can't send a header, so
 * `GET /api/svc/curator/thumb` is forwarded as well, and no other read (ADR 0021).
 *
 * Everything here is pure: the route passes `process.env` in, so the rules are
 * testable without a server.
 *
 * - **Target.** The service's server URL, `ARGUS_<SERVICE>_URL` (argus-cortex
 *   `peers`), not the browser's `ARGUS_<SERVICE>_BROWSER_URL`: in compose that
 *   is the service's DNS name (`http://argus-lens:8100`).
 * - **Token.** As `argus_cortex.peers.peer_token`: each legacy name, then
 *   `ARGUS_<SERVICE>_API_TOKEN`; blank is unset. Node has no suite file, so
 *   only the environment is read. With no token the write goes without one and
 *   the service answers `401` or `503`, which names the variable.
 * - **Plain http.** As `peer_auth_headers`: no token over `http://` to a host
 *   that is neither loopback nor in `ARGUS_PLAIN_HTTP_KEY_HOSTS`.
 * - **Cross-site.** The proxy holds the token, so it must not write for any
 *   page that can reach it. As argus-cortex `cross_site_refuse`, it forwards
 *   only a request whose `Origin` is this server's own `Host`, and only when
 *   that host is an IP literal, `localhost` or listed in
 *   `ARGUS_STUDIO_TRUSTED_HOSTS` (a DNS-rebound page sends its own name as
 *   both). Unlike the services it also refuses a missing `Origin`, which
 *   browsers send on every write. This stops browsers only: a script can send
 *   any `Origin`, so whoever reaches this port can write with the token, and
 *   the port's reach (`FRONTEND_PUBLISH`, or an authenticating proxy) is what
 *   decides who that is (ADR 0016, "Consequences").
 */

/** A service whose writes go through the proxy. */
export interface TokenService {
  /** `ARGUS_<SERVICE>_URL`: the service's server URL. */
  urlEnv: string;
  /** Where the service listens when `urlEnv` is unset (a host `npm run dev`). */
  defaultUrl: string;
  /** Token variables, read in order: legacy names first, `ARGUS_<SERVICE>_API_TOKEN` last. */
  tokenEnv: readonly string[];
}

export const TOKEN_SERVICES: Readonly<Record<string, TokenService>> = {
  lens: {
    urlEnv: "ARGUS_LENS_URL",
    defaultUrl: "http://localhost:8100",
    tokenEnv: ["LENS_API_TOKEN", "ARGUS_LENS_API_TOKEN"],
  },
  curator: { urlEnv: "ARGUS_CURATOR_URL", defaultUrl: "http://localhost:8101", tokenEnv: ["ARGUS_CURATOR_API_TOKEN"] },
  forge: { urlEnv: "ARGUS_FORGE_URL", defaultUrl: "http://localhost:8103", tokenEnv: ["ARGUS_FORGE_API_TOKEN"] },
  proof: { urlEnv: "ARGUS_PROOF_URL", defaultUrl: "http://localhost:8104", tokenEnv: ["ARGUS_PROOF_API_TOKEN"] },
};

export const PLAIN_HTTP_KEY_HOSTS_VAR = "ARGUS_PLAIN_HTTP_KEY_HOSTS";
export const TRUSTED_HOSTS_VAR = "ARGUS_STUDIO_TRUSTED_HOSTS";

type Env = Record<string, string | undefined>;

const list = (raw: string | undefined) =>
  (raw ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** Where a write goes, or why it goes nowhere: an HTTP status and a detail for the browser. */
export type Target = { url: URL } | { status: number; detail: string };

/** The service's URL for `path` (decoded segments, as Next passes them), keeping the query. */
export function proxyTarget(service: string, path: readonly string[], search: string, env: Env): Target {
  const svc = Object.hasOwn(TOKEN_SERVICES, service) ? TOKEN_SERVICES[service] : undefined;
  if (!svc) return { status: 404, detail: `no write proxy for ${service}` };
  if (path.some((seg) => seg === "" || seg === "." || seg === "..")) return { status: 400, detail: "bad path" };
  const base = (env[svc.urlEnv]?.trim() || svc.defaultUrl).replace(/\/+$/, "");
  const bad = { status: 500, detail: `${svc.urlEnv} on the studio server is not an http(s) URL` };
  let url: URL;
  try {
    url = new URL(`${base}/${path.map(encodeURIComponent).join("/")}`);
  } catch {
    return bad;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return bad;
  url.search = search;
  return { url };
}

/**
 * Where a read goes. Only curator's `/thumb` does, with the two parameters the page sends: exactly one `scan_id`
 * and one `path`, neither empty. Curator keeps the path inside that scan's folder. Nothing else the caller put in
 * the query is passed on.
 */
export function readTarget(service: string, path: readonly string[], search: string, env: Env): Target {
  if (service !== "curator" || path.length !== 1 || path[0] !== "thumb") {
    return { status: 405, detail: "the studio server forwards no read but curator's /thumb" };
  }
  const given = new URLSearchParams(search);
  const query = new URLSearchParams();
  for (const name of ["scan_id", "path"]) {
    const values = given.getAll(name);
    if (values.length !== 1 || !values[0]) return { status: 400, detail: `a thumbnail needs one ${name}` };
    query.set(name, values[0]);
  }
  return proxyTarget(service, path, query.toString(), env);
}

/** The first token set for `service`, as `peer_token` reads it; null when none is. */
export function serviceToken(service: string, env: Env): string | null {
  for (const name of TOKEN_SERVICES[service]?.tokenEnv ?? []) {
    const value = env[name]?.trim();
    if (value) return value;
  }
  return null;
}

/** A bare host name: lower case, no trailing dot, IPv6 brackets dropped. */
const bareHost = (hostname: string) => hostname.toLowerCase().replace(/\.$/, "").replace(/^\[(.*)\]$/, "$1");

function isIpLiteral(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return host.split(".").every((n) => Number(n) <= 255);
  return host.includes(":") && /^[0-9a-f:.]+$/.test(host);
}

function isLoopback(host: string): boolean {
  if (host === "localhost" || host === "::1") return true;
  if (/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) {
    return host.split(".").every((n) => Number(n) <= 255);
  }
  // Dual-stack IPv4-mapped IPv6 loopback (::ffff:127.0.0.1, which URL normalizes to ::ffff:7f00:1).
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(host);
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16);
    return (hi >> 8) === 0x7f;
  }
  const mappedV4 = /^::ffff:(127\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(host);
  if (mappedV4) return mappedV4[1].split(".").every((n) => Number(n) <= 255);
  return false;
}

const DEFAULT_PORTS: Readonly<Record<string, string>> = { http: "80", https: "443" };

/** Normalize a bracketed IPv6 literal through URL so `[fd00::01]` matches `fd00::1`; null if invalid. */
function normalizeIpv6(host: string): string | null {
  try {
    const parsed = new URL(`http://[${host}]`);
    const bare = bareHost(parsed.hostname);
    return bare.includes(":") ? bare : null;
  } catch {
    return null;
  }
}

/**
 * Parse a lower-cased `scheme://host[:port]` allow-list entry, matching `argus_cortex.net._scheme_entry`.
 * Strict: only `http`/`https`, no path/query/fragment/userinfo/whitespace, valid port 1-65535.
 */
function parseSchemeEntry(entry: string): { scheme: string; host: string; port: string } | null {
  const sep = entry.indexOf("://");
  const scheme = entry.slice(0, sep);
  const netloc = entry.slice(sep + 3);
  if (!(scheme in DEFAULT_PORTS) || !netloc || /[/?#@\\\s]/.test(netloc)) return null;
  let host: string;
  let portStr: string | null = null;
  if (netloc.startsWith("[")) {
    const close = netloc.indexOf("]");
    if (close === -1) return null;
    const rawHost = netloc.slice(1, close);
    const rest = netloc.slice(close + 1);
    if (rest && !rest.startsWith(":")) return null;
    const norm = normalizeIpv6(rawHost);
    if (!norm) return null;
    host = norm;
    portStr = rest ? rest.slice(1) : null;
  } else {
    const colon = netloc.indexOf(":");
    if (colon === -1) {
      host = netloc.replace(/\.+$/, "");
    } else {
      const rest = netloc.slice(colon + 1);
      if (rest.includes(":")) return null; // unbracketed IPv6 is ambiguous
      host = netloc.slice(0, colon).replace(/\.+$/, "");
      portStr = rest;
    }
  }
  if (!host) return null;
  if (portStr === null) return { scheme, host, port: DEFAULT_PORTS[scheme] };
  if (!/^\d+$/.test(portStr)) return null;
  const n = Number(portStr);
  if (n <= 0 || n >= 65536) return null;
  return { scheme, host, port: String(n) };
}

/** Whether `(scheme, host, port)` matches an allow-list entry, as `argus_cortex.net._allowed`. */
function isAllowedHost(scheme: string, host: string, port: string, entries: readonly string[]): boolean {
  for (const raw of entries) {
    const entry = raw.replace(/\.+$/, "");
    if (!entry) continue;
    if (entry.includes("://")) {
      const parsed = parseSchemeEntry(entry);
      if (parsed && parsed.scheme === scheme && parsed.host === host && parsed.port === port) return true;
      continue;
    }
    let h: string;
    let p: string;
    if (entry.startsWith("[")) {
      const close = entry.indexOf("]");
      if (close === -1) continue;
      const rawHost = entry.slice(1, close);
      h = normalizeIpv6(rawHost) ?? rawHost;
      p = entry.slice(close + 1).replace(/^:+/, "");
    } else if (entry.split(":").length === 2) {
      [h, p] = entry.split(":");
    } else {
      [h, p] = [entry, ""];
    }
    if (h.replace(/\.+$/, "") === host && (!p || p === port)) return true;
  }
  return false;
}

/** `host:port` when `url` is plain http to a host neither loopback nor allow-listed, else null (`plaintext_credential_host`). */
export function plaintextCredentialHost(url: URL, env: Env): string | null {
  if (url.protocol !== "http:") return null;
  const host = bareHost(url.hostname);
  const port = url.port || "80";
  if (isLoopback(host)) return null;
  if (isAllowedHost("http", host, port, list(env[PLAIN_HTTP_KEY_HOSTS_VAR]))) return null;
  return host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
}

/** The headers that authenticate a call to `service` at `url`: the bearer token, or nothing. */
export function authHeaders(service: string, url: URL, env: Env): Record<string, string> {
  const token = serviceToken(service, env);
  if (!token || plaintextCredentialHost(url, env)) return {};
  return { Authorization: `Bearer ${token}` };
}

/** Why the proxy won't forward a write (or *what*) with these request headers, or null when it will. */
export function crossSiteRefusal(headers: Headers, env: Env, what: "write" | "read" = "write"): string | null {
  const origin = headers.get("origin");
  const host = headers.get("host")?.toLowerCase();
  if (!origin) return `a ${what} through the studio needs an Origin header`;
  const refusal = `cross-site ${what} from ${origin} is not allowed`;
  if (!host || /[/?#@\\\s]/.test(host)) return refusal;
  let parsedOrigin: URL;
  let parsedHost: URL;
  try {
    parsedOrigin = new URL(origin);
    parsedHost = new URL(`${parsedOrigin.protocol}//${host}`);
  } catch {
    return refusal;
  }
  if (parsedOrigin.protocol !== "http:" && parsedOrigin.protocol !== "https:") return refusal;
  if (parsedOrigin.origin !== origin.toLowerCase()) return refusal;
  if (parsedOrigin.host !== parsedHost.host) return refusal;
  const name = bareHost(parsedHost.hostname);
  if (name === "localhost" || isIpLiteral(name) || list(env[TRUSTED_HOSTS_VAR]).includes(name)) return null;
  return `the studio is reached as ${name}, which is not in ${TRUSTED_HOSTS_VAR}`;
}

/**
 * {@link crossSiteRefusal} for an `<img>` request, which carries no `Origin`. The browser says who asked in
 * `Sec-Fetch-Site`, or, on plain http off localhost where it leaves that out, in `Referer`. With neither it is
 * refused, as a write with no `Origin` is. The `Host` rule is the same one.
 */
export function crossSiteReadRefusal(headers: Headers, env: Env): string | null {
  const site = headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return `a ${site} read is not allowed`;
  const host = headers.get("host") ?? "";
  const from = headers.get("origin") ?? headers.get("referer") ?? (site === null ? null : `http://${host}`);
  if (from === null) return "a read through the studio needs a Sec-Fetch-Site or Referer header";
  let origin: string;
  try {
    origin = new URL(from).origin;
  } catch {
    return "cross-site read is not allowed";
  }
  return crossSiteRefusal(new Headers({ origin, host }), env, "read");
}

/** Request headers passed on to the service: the body's type and what the clients set, never cookies or the caller's auth. */
const FORWARD_REQUEST = ["content-type", "accept", "idempotency-key", "last-event-id"];

export function forwardRequestHeaders(incoming: Headers, auth: Record<string, string>): Headers {
  const out = new Headers();
  for (const name of FORWARD_REQUEST) {
    const value = incoming.get(name);
    if (value !== null) out.set(name, value);
  }
  for (const [name, value] of Object.entries(auth)) out.set(name, value);
  return out;
}

/**
 * Response headers passed back to the browser. `fetch` has already decoded the
 * body, so its length and encoding no longer hold; hop-by-hop headers, cookies
 * and CORS headers have no meaning on the studio's own origin. `no-transform`
 * keeps Next's compression from buffering a stream (NDJSON, SSE).
 */
const DROP_RESPONSE = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "set-cookie",
  "transfer-encoding",
]);

export function forwardResponseHeaders(upstream: Headers): Headers {
  const out = new Headers();
  upstream.forEach((value, name) => {
    if (!DROP_RESPONSE.has(name) && !name.startsWith("access-control-")) out.set(name, value);
  });
  out.set("cache-control", "no-store, no-transform");
  return out;
}

/**
 * Response headers for a curator image: its type and nothing else of curator's. No cache may show it again without
 * asking curator, which may have blurred or refused it since; a `no-store` from curator is kept. The bytes come from
 * someone's files and now sit on the studio's origin, so they are never sniffed or run as a document, and another
 * site's page can't embed them.
 */
export function imageResponseHeaders(upstream: Headers): Headers {
  const out = new Headers({
    "cache-control": /\bno-store\b/i.test(upstream.get("cache-control") ?? "") ? "private, no-store" : "private, no-cache",
    "content-security-policy": "default-src 'none'; sandbox",
    "cross-origin-resource-policy": "same-origin",
    "x-content-type-options": "nosniff",
  });
  const type = upstream.get("content-type");
  if (type !== null) out.set("content-type", type);
  return out;
}

/**
 * What the server's log may say about a failed call: an error code or name, never the message. Node's error for a
 * header it can't send quotes the header's value, and that is the token.
 */
export function failureReason(err: unknown): string {
  const code = (e: unknown) => (e instanceof Error && "code" in e && typeof e.code === "string" ? e.code : null);
  if (!(err instanceof Error)) return "unknown error";
  return code(err.cause) ?? code(err) ?? err.name;
}
