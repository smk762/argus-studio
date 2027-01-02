// The studio server's route to curator's thumbnails (ADR 0021): what it sends, to whom it answers, and that the
// service token stays on this side of it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A made-up value: a real one may be exported in the shell.
const TOKEN = "made-up-token";
const THUMB = "scan_id=s1&path=set%2Fa%26b.jpg";

type Call = { url: string; init: RequestInit };

/** The route, loaded fresh: the UI mode is read once per server. */
async function load(env: Record<string, string> = {}) {
  const all = { ARGUS_CURATOR_UI_MODE: "live", ARGUS_CURATOR_URL: "http://localhost:8101", ARGUS_CURATOR_API_TOKEN: TOKEN, ...env };
  for (const [name, value] of Object.entries(all)) vi.stubEnv(name, value);
  vi.resetModules();
  const { GET } = await import("./route.server");
  return (path: string, headers: Record<string, string> = {}, init: RequestInit = {}) => {
    const [service, ...rest] = path.split("?")[0].split("/");
    const request = new Request(`http://localhost:3000/api/svc/${path}`, {
      headers: { host: "localhost:3000", "sec-fetch-site": "same-origin", ...headers },
      ...init,
    });
    return GET(request, { params: Promise.resolve({ service, path: rest }) });
  };
}

function curator(reply: () => Response): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return reply();
  });
  return calls;
}

const webp = (headers: Record<string, string> = {}) => () =>
  new Response("bytes", { headers: { "content-type": "image/webp", ...headers } });

const sent = (call: Call) => new Headers(call.init.headers);

/** Everything the browser can see of a reply. */
const visible = async (r: Response) => JSON.stringify([...r.headers]) + r.statusText + (await r.text());

describe("GET /api/svc/curator/thumb", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends the thumbnail's request to curator with the token, in the header alone", async () => {
    const calls = curator(webp());
    const reply = await (await load())(`curator/thumb?${THUMB}`, { cookie: "s=1", authorization: "Bearer from-the-browser" });
    expect(reply.status).toBe(200);
    expect(calls.map((c) => c.url)).toEqual([`http://localhost:8101/thumb?${THUMB}`]);
    expect(sent(calls[0]).get("authorization")).toBe(`Bearer ${TOKEN}`);
    expect(sent(calls[0]).has("cookie")).toBe(false);
    expect(calls[0].init.redirect).toBe("manual");
  });

  it("sends no Authorization with no token set, and none over plain http to an unlisted host", async () => {
    const calls = curator(webp());
    const headers = { authorization: "Bearer from-the-browser" };
    expect((await (await load({ ARGUS_CURATOR_API_TOKEN: "" }))(`curator/thumb?${THUMB}`, headers)).status).toBe(200);
    await (await load({ ARGUS_CURATOR_URL: "http://curator.example:8101", ARGUS_PLAIN_HTTP_KEY_HOSTS: "" }))(`curator/thumb?${THUMB}`);
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(sent(call).has("authorization")).toBe(false);
  });

  it("hands back the image and its type, kept by no cache without asking curator again", async () => {
    curator(webp({ "set-cookie": "a=b", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600", etag: '"1"' }));
    const reply = await (await load())(`curator/thumb?${THUMB}`);
    expect(Object.fromEntries(reply.headers)).toEqual({
      "cache-control": "private, no-cache",
      "content-security-policy": "default-src 'none'; sandbox",
      "content-type": "image/webp",
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
    });
    expect(await reply.text()).toBe("bytes");

    curator(webp({ "cache-control": "no-store" }));
    expect((await (await load())(`curator/thumb?${THUMB}`)).headers.get("cache-control")).toBe("private, no-store");
  });

  it("passes curator's refusals on, and the token in none of them", async () => {
    for (const status of [401, 403, 404, 503]) {
      curator(() => Response.json({ detail: `refused ${status}` }, { status }));
      const reply = await (await load())(`curator/thumb?${THUMB}`);
      expect(reply.status).toBe(status);
      expect(reply.headers.get("content-type")).toBe("application/json");
      const seen = await visible(reply);
      expect(seen).toContain(`refused ${status}`);
      expect(seen).not.toContain(TOKEN);
    }
  });

  it("names the variable when curator is unreachable, with the token in neither the reply nor the log", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    });
    const down = await (await load())(`curator/thumb?${THUMB}`);
    expect(down.status).toBe(502);
    expect(await visible(down)).toContain("ARGUS_CURATOR_URL");
    expect(JSON.stringify(warn.mock.calls)).toContain("ECONNREFUSED");

    // Node's own error for a header it can't send quotes the value.
    vi.stubGlobal("fetch", async (_url: URL, init: RequestInit) => {
      new Headers(init.headers);
      throw new Error("the header was taken");
    });
    const bad = await (await load({ ARGUS_CURATOR_API_TOKEN: `${TOKEN}\nx` }))(`curator/thumb?${THUMB}`);
    expect(bad.status).toBe(502);
    expect(await visible(bad)).not.toContain(TOKEN);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(TOKEN);
  });

  it("is no open proxy: no other service, route, method or parameter", async () => {
    const calls = curator(webp());
    const get = await load();
    for (const path of ["curator/scans", "curator/image", "curator/thumb/x", "curator/health", "curator/scan/s1", "lens/thumb", "quarry/thumb", "constructor/thumb"]) {
      expect((await get(`${path}?${THUMB}`)).status, path).toBe(405);
    }
    expect((await get(`curator/thumb?${THUMB}`, {}, { method: "HEAD" })).status).toBe(405);
    for (const query of ["", "scan_id=s1", "path=a.jpg", "scan_id=&path=a.jpg", "scan_id=s1&path=", `${THUMB}&path=b.jpg`, `${THUMB}&scan_id=s2`]) {
      expect((await get(`curator/thumb?${query}`)).status, query).toBe(400);
    }
    expect(calls).toHaveLength(0);
    await get(`curator/thumb?${THUMB}&url=http%3A%2F%2Felsewhere.example&token=x`);
    expect(calls.map((c) => c.url)).toEqual([`http://localhost:8101/thumb?${THUMB}`]);
  });

  it("answers only the studio's own page, as a write does", async () => {
    const calls = curator(webp());
    const get = await load({ ARGUS_STUDIO_TRUSTED_HOSTS: "studio.example" });
    const status = async (headers: Record<string, string>) => {
      const request = new Request(`http://localhost:3000/api/svc/curator/thumb?${THUMB}`, { headers });
      const { GET } = await import("./route.server");
      return (await GET(request, { params: Promise.resolve({ service: "curator", path: ["thumb"] }) })).status;
    };
    const refused: Record<string, string>[] = [
      { host: "localhost:3000", "sec-fetch-site": "cross-site" },
      { host: "localhost:3000", "sec-fetch-site": "same-site", referer: "http://localhost:3000/curate" },
      { host: "localhost:3000", referer: "http://evil.test/" },
      { host: "localhost:3000", referer: "nonsense" },
      { host: "localhost:3000" },
      { "sec-fetch-site": "same-origin" },
      // DNS rebinding: the other site's name is the Host too.
      { host: "evil.test:3000", "sec-fetch-site": "same-origin" },
      { host: "evil.test:3000", referer: "http://evil.test:3000/" },
      { host: "evil.test:3000", "sec-fetch-site": "same-origin", "x-forwarded-host": "localhost:3000" },
    ];
    for (const headers of refused) expect(await status(headers), JSON.stringify(headers)).toBe(403);
    expect(calls).toHaveLength(0);
    const taken: Record<string, string>[] = [
      { host: "localhost:3000", "sec-fetch-site": "same-origin" },
      { host: "203.0.113.10:3000", referer: "http://203.0.113.10:3000/curate" },
      { host: "studio.example", "sec-fetch-site": "same-origin", referer: "https://studio.example/curate" },
    ];
    for (const headers of taken) expect(await status(headers), JSON.stringify(headers)).toBe(200);
    expect((await get(`curator/thumb?${THUMB}`)).status).toBe(200);
  });

  it("serves nothing while the studio shows the bundled sample", async () => {
    const calls = curator(webp());
    expect((await (await load({ ARGUS_CURATOR_UI_MODE: "demo" }))(`curator/thumb?${THUMB}`)).status).toBe(404);
    expect(calls).toHaveLength(0);
  });
});
