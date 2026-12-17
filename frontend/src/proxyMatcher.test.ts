import { describe, expect, it } from "vitest";

import { config } from "@/proxy";

// The CSP proxy (proxy.ts) buffers the body of every request it matches and
// keeps only its first proxyClientMaxBodySize (10 MB), so it must never match
// the write proxy's uploads (ADR 0016; the v0.7.0 release review).
const source = config.matcher[0].source;
const matches = (path: string) => new RegExp(`^${source}$`).test(path);

describe("the CSP proxy's matcher", () => {
  it("leaves the write proxy alone, uploads included", () => {
    expect(matches("/api/svc/curator/upload")).toBe(false);
    expect(matches("/api/svc/lens/caption/stream")).toBe(false);
    expect(matches("/api/svc/proof/run/stream")).toBe(false);
  });

  it("still covers pages", () => {
    expect(matches("/")).toBe(true);
    expect(matches("/curate")).toBe(true);
    expect(matches("/proof")).toBe(true);
    expect(matches("/_next/static/chunk.js")).toBe(false);
  });
});
