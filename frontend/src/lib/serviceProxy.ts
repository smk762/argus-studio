/**
 * The studio server's write proxy for services that take a service token
 * (ADR 0016; argus-cortex ADR-0012).
 *
 * argus-lens, argus-curator, argus-forge and argus-proof refuse a write (any method but
 * GET, HEAD or OPTIONS) without `Authorization: Bearer <token>`. The browser
 * must never hold that token, so it sends those writes to this server under
 * {@link WRITE_PROXY_PREFIX}, and `app/api/svc/[service]/[...path]/route.ts`
 * forwards them with the token added. Reads still go from the browser to each
 * service directly (ADR 0002).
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

import { WRITE_PROXY_PREFIX } from "@/lib/curatorEnv";

export { WRITE_PROXY_PREFIX };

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
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

/** `host:port` when `url` is plain http to a host neither loopback nor allow-listed, else null (`plaintext_credential_host`). */
export function plaintextCredentialHost(url: URL, env: Env): string | null {
  if (url.protocol !== "http:") return null;
  const host = bareHost(url.hostname);
  const port = url.port || "80";
  if (isLoopback(host)) return null;
  for (const entry of list(env[PLAIN_HTTP_KEY_HOSTS_VAR])) {
    let h: string;
    let p: string;
    if (entry.startsWith("[")) {
      [h, p] = [entry.slice(1, entry.indexOf("]")), entry.slice(entry.indexOf("]") + 1).replace(/^:/, "")];
    } else if (entry.split(":").length === 2) {
      [h, p] = entry.split(":");
    } else {
      [h, p] = [entry, ""];
    }
    if (h.replace(/\.$/, "") === host && (!p || p === port)) return null;
  }
  return host.includes(":") ? `[${host}]:${port}` : `${host}:${port}`;
}

/** The headers that authenticate a write to `service` at `url`: the bearer token, or nothing. */
export function authHeaders(service: string, url: URL, env: Env): Record<string, string> {
  const token = serviceToken(service, env);
  if (!token || plaintextCredentialHost(url, env)) return {};
  return { Authorization: `Bearer ${token}` };
}

/** Why the proxy won't forward a write with these request headers, or null when it will. */
export function crossSiteRefusal(headers: Headers, env: Env): string | null {
  const origin = headers.get("origin");
  const host = headers.get("host")?.toLowerCase();
  if (!origin) return "a write through the studio needs an Origin header";
  if (!host || origin.toLowerCase().split("://")[1] !== host) return `cross-site write from ${origin} is not allowed`;
  let name: string;
  try {
    name = bareHost(new URL(`http://${host}`).hostname);
  } catch {
    return `cross-site write from ${origin} is not allowed`;
  }
  if (name === "localhost" || isIpLiteral(name) || list(env[TRUSTED_HOSTS_VAR]).includes(name)) return null;
  return `the studio is reached as ${name}, which is not in ${TRUSTED_HOSTS_VAR}`;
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
