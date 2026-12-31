import { describe, expect, it } from "vitest";

import {
  authHeaders,
  crossSiteRefusal,
  forwardRequestHeaders,
  forwardResponseHeaders,
  plaintextCredentialHost,
  proxyTarget,
  serviceToken,
} from "@/lib/serviceProxy";

// Made-up token values: a real one may be exported in the shell.
const TOKEN = "made-up-token";

describe("proxyTarget", () => {
  const href = (t: ReturnType<typeof proxyTarget>) => ("url" in t ? t.url.href : t);

  it("joins the path onto the service's server URL, keeping the query", () => {
    const t = proxyTarget("curator", ["scan", "a b", "delete"], "?x=1", { ARGUS_CURATOR_URL: "http://argus-curator:8101/" });
    expect(href(t)).toBe("http://argus-curator:8101/scan/a%20b/delete?x=1");
  });

  it("falls back to the localhost default when the server URL is unset or blank", () => {
    expect(href(proxyTarget("lens", ["caption", "url"], "", {}))).toBe("http://localhost:8100/caption/url");
    expect(href(proxyTarget("forge", ["run"], "", { ARGUS_FORGE_URL: " " }))).toBe("http://localhost:8103/run");
    expect(href(proxyTarget("proof", ["run", "stream"], "", {}))).toBe("http://localhost:8104/run/stream");
  });

  it("keeps an encoded slash inside its segment", () => {
    expect(href(proxyTarget("lens", ["a/b"], "", {}))).toBe("http://localhost:8100/a%2Fb");
  });

  it("refuses a service without a token, and a dot or empty segment", () => {
    expect(proxyTarget("atlas", ["bake"], "", {})).toEqual({ status: 404, detail: "no write proxy for atlas" });
    expect(proxyTarget("toString", ["x"], "", {})).toMatchObject({ status: 404 });
    expect(proxyTarget("lens", ["..", "admin"], "", {})).toMatchObject({ status: 400 });
    expect(proxyTarget("lens", ["a", "."], "", {})).toMatchObject({ status: 400 });
    expect(proxyTarget("lens", ["a", ""], "", {})).toMatchObject({ status: 400 });
  });

  it("names the variable when the server URL is not http(s), such as a pre-rename browser path", () => {
    const bad = { status: 500, detail: "ARGUS_LENS_URL on the studio server is not an http(s) URL" };
    expect(proxyTarget("lens", ["x"], "", { ARGUS_LENS_URL: "file:///etc" })).toEqual(bad);
    expect(proxyTarget("lens", ["x"], "", { ARGUS_LENS_URL: "/api/lens" })).toEqual(bad);
  });
});

describe("serviceToken", () => {
  it("reads lens's legacy name first, then ARGUS_LENS_API_TOKEN", () => {
    expect(serviceToken("lens", { LENS_API_TOKEN: "old", ARGUS_LENS_API_TOKEN: "new" })).toBe("old");
    expect(serviceToken("lens", { LENS_API_TOKEN: " ", ARGUS_LENS_API_TOKEN: "new" })).toBe("new");
  });

  it("reads each service's own variable, and nothing for an unset or blank one", () => {
    expect(serviceToken("curator", { ARGUS_CURATOR_API_TOKEN: TOKEN })).toBe(TOKEN);
    expect(serviceToken("forge", { ARGUS_FORGE_API_TOKEN: TOKEN })).toBe(TOKEN);
    expect(serviceToken("forge", { ARGUS_CURATOR_API_TOKEN: TOKEN })).toBeNull();
    expect(serviceToken("proof", { ARGUS_PROOF_API_TOKEN: TOKEN })).toBe(TOKEN);
    expect(serviceToken("proof", { ARGUS_FORGE_API_TOKEN: TOKEN })).toBeNull();
    expect(serviceToken("curator", { ARGUS_CURATOR_API_TOKEN: "" })).toBeNull();
  });
});

describe("plain http", () => {
  const env = { ARGUS_PLAIN_HTTP_KEY_HOSTS: "argus-lens:8100, argus-curator , [fd00::1]:8103" };

  it("allows https, loopback and listed hosts", () => {
    expect(plaintextCredentialHost(new URL("https://lens.example"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://localhost:8100"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://LOCALHOST.:8100"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://127.0.0.5:8100"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://[::1]:8100"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://[::ffff:127.0.0.1]:8100"), {})).toBeNull();
    expect(plaintextCredentialHost(new URL("http://argus-lens:8100"), env)).toBeNull();
    expect(plaintextCredentialHost(new URL("http://argus-curator:9999"), env)).toBeNull();
    expect(plaintextCredentialHost(new URL("http://[fd00::1]:8103"), env)).toBeNull();
  });

  it("matches argus_cortex.net on loopback boundaries, port zero, and scheme-qualified entries", () => {
    // Non-loopback IPv4-mapped IPv6 and *.localhost are not loopback.
    expect(plaintextCredentialHost(new URL("http://[::ffff:10.0.0.1]:8100"), {})).toBe("[::ffff:a00:1]:8100");
    expect(plaintextCredentialHost(new URL("http://a.localhost"), {})).toBe("a.localhost:80");
    expect(plaintextCredentialHost(new URL("http://a.localhost"), { ARGUS_PLAIN_HTTP_KEY_HOSTS: "a.localhost" })).toBeNull();
    expect(plaintextCredentialHost(new URL("http://example.test:0/"), {})).toBe("example.test:0");

    // Scheme-qualified entries match argus_cortex.net._scheme_entry.
    const check = (entry: string, url = "http://ollama.lan:11434/api") =>
      plaintextCredentialHost(new URL(url), { ARGUS_PLAIN_HTTP_KEY_HOSTS: `other.test,${entry}` });
    expect(check("http://ollama.lan:11434")).toBeNull();
    expect(check("HTTP://OLLAMA.LAN:11434")).toBeNull();
    expect(check("https://ollama.lan:11434")).toBe("ollama.lan:11434"); // https never admits http
    expect(check("http://ollama.lan")).toBe("ollama.lan:11434"); // default port 80, not 11434
    expect(check("http://ollama.lan", "http://ollama.lan/api")).toBeNull();
    expect(check("http://ollama.lan:11434/")).toBe("ollama.lan:11434"); // trailing path is malformed
    expect(check("http://[fd00::01]:8103", "http://[fd00::1]:8103/x")).toBeNull();
    expect(check("http://ollama.lan:99999")).toBe("ollama.lan:11434"); // out-of-range port
  });

  it("names a host neither loopback nor listed, a listed host on another port included", () => {
    expect(plaintextCredentialHost(new URL("http://argus-lens:8101"), env)).toBe("argus-lens:8101");
    expect(plaintextCredentialHost(new URL("http://192.168.1.5"), env)).toBe("192.168.1.5:80");
    expect(plaintextCredentialHost(new URL("http://[fd00::2]:8103"), env)).toBe("[fd00::2]:8103");
  });

  it("sends the token only where it may go", () => {
    const token = { ARGUS_LENS_API_TOKEN: TOKEN };
    expect(authHeaders("lens", new URL("http://localhost:8100/x"), token)).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(authHeaders("lens", new URL("http://argus-lens:8100/x"), token)).toEqual({});
    expect(authHeaders("lens", new URL("http://argus-lens:8100/x"), { ...token, ...env })).toEqual({
      Authorization: `Bearer ${TOKEN}`,
    });
    expect(authHeaders("lens", new URL("http://localhost:8100/x"), {})).toEqual({});
  });
});

describe("crossSiteRefusal", () => {
  const h = (origin: string | null, host: string | null) => {
    const headers = new Headers();
    if (origin !== null) headers.set("origin", origin);
    if (host !== null) headers.set("host", host);
    return headers;
  };

  it("forwards a write from the studio's own page on localhost or an IP", () => {
    expect(crossSiteRefusal(h("http://localhost:3000", "localhost:3000"), {})).toBeNull();
    expect(crossSiteRefusal(h("http://127.0.0.1:3000", "127.0.0.1:3000"), {})).toBeNull();
    expect(crossSiteRefusal(h("http://192.168.1.20:3000", "192.168.1.20:3000"), {})).toBeNull();
    expect(crossSiteRefusal(h("http://[::1]:3000", "[::1]:3000"), {})).toBeNull();
  });

  it("refuses a missing or foreign Origin", () => {
    expect(crossSiteRefusal(h(null, "localhost:3000"), {})).toMatch(/Origin/);
    expect(crossSiteRefusal(h("null", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://evil.test", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3001", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000", null), {})).toMatch(/cross-site/);
  });

  it("refuses non-http(s) schemes and malformed Origins with extra components", () => {
    expect(crossSiteRefusal(h("foo://localhost:3000", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000://evil.example", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000/", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000/path", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000?a=1", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://localhost:3000#frag", "localhost:3000"), {})).toMatch(/cross-site/);
    expect(crossSiteRefusal(h("http://user@localhost:3000", "localhost:3000"), {})).toMatch(/cross-site/);
  });

  it("refuses a DNS name unless ARGUS_STUDIO_TRUSTED_HOSTS lists it", () => {
    const rebound = h("https://studio.example", "studio.example");
    expect(crossSiteRefusal(rebound, {})).toMatch(/ARGUS_STUDIO_TRUSTED_HOSTS/);
    expect(crossSiteRefusal(rebound, { ARGUS_STUDIO_TRUSTED_HOSTS: "other.example, STUDIO.example" })).toBeNull();
    expect(crossSiteRefusal(h("http://1.2.3.4.evil.test", "1.2.3.4.evil.test"), {})).toMatch(/not in/);
  });
});

describe("forwarded headers", () => {
  it("passes the body's type and the clients' headers, never cookies or the caller's own Authorization", () => {
    const incoming = new Headers({
      "content-type": "application/json",
      "idempotency-key": "k1",
      cookie: "session=1",
      authorization: "Bearer from-the-browser",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    });
    const out = forwardRequestHeaders(incoming, {});
    expect([...out.keys()].sort()).toEqual(["content-type", "idempotency-key"]);
    expect(forwardRequestHeaders(incoming, { Authorization: `Bearer ${TOKEN}` }).get("authorization")).toBe(`Bearer ${TOKEN}`);
  });

  it("drops what no longer holds on the studio's origin, and marks the reply no-transform", () => {
    const out = forwardResponseHeaders(
      new Headers({
        "content-type": "application/x-ndjson",
        "content-encoding": "gzip",
        "content-length": "10",
        "set-cookie": "a=b",
        "access-control-allow-origin": "*",
        "idempotent-replayed": "true",
      }),
    );
    expect(Object.fromEntries(out)).toEqual({
      "cache-control": "no-store, no-transform",
      "content-type": "application/x-ndjson",
      "idempotent-replayed": "true",
    });
  });
});
