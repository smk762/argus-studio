import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveRuntimeConfig, runtimeConfigScript } from "@/lib/runtimeConfig";

afterEach(() => vi.restoreAllMocks());

describe("resolveRuntimeConfig", () => {
  it("defaults every base to the localhost dev port and demo mode", () => {
    const c = resolveRuntimeConfig({});
    expect(c.darkroomUrl).toBe("http://localhost:8106");
    expect([c.lensUrl, c.curatorUrl, c.quarryUrl, c.forgeUrl, c.proofUrl, c.atlasUrl]).toEqual([
      "http://localhost:8100",
      "http://localhost:8101",
      "http://localhost:8102",
      "http://localhost:8103",
      "http://localhost:8104",
      "http://localhost:8105",
    ]);
    expect(c.curatorUiMode).toBe("demo");
    expect(c.curatorSourcePath).toBe("");
  });

  it("prefers the runtime name over the legacy NEXT_PUBLIC_* one", () => {
    const c = resolveRuntimeConfig({
      ARGUS_LENS_BROWSER_URL: "https://lens.example",
      NEXT_PUBLIC_API_URL: "https://legacy.example",
      NEXT_PUBLIC_CURATOR_URL: "https://curator.example",
    });
    expect(c.lensUrl).toBe("https://lens.example");
    expect(c.curatorUrl).toBe("https://curator.example");
  });

  it("keeps an explicitly empty URL as same-origin rather than the default", () => {
    expect(resolveRuntimeConfig({ ARGUS_QUARRY_BROWSER_URL: "" }).quarryUrl).toBe("");
    expect(resolveRuntimeConfig({ ARGUS_QUARRY_BROWSER_URL: "/" }).quarryUrl).toBe("");
  });

  it("strips trailing slashes from bases and path prefixes", () => {
    const c = resolveRuntimeConfig({ ARGUS_FORGE_BROWSER_URL: " https://forge.example/// ", ARGUS_PROOF_BROWSER_URL: "/api/proof/" });
    expect(c.forgeUrl).toBe("https://forge.example");
    expect(c.proofUrl).toBe("/api/proof");
  });

  // Audit pack-argus-studio-99c6bfbf29: `//host` starts with "/" but a browser sends it to another host.
  it.each(["//evil.example", "//evil.example/api", "/\\evil.example"])("does not take %s for a path", (value) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const c = resolveRuntimeConfig({ ARGUS_LENS_BROWSER_URL: value, ARGUS_MASK_UI_URL: value });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ARGUS_LENS_BROWSER_URL"));
    expect(c.maskUrl).toBe(""); // a link is dropped, not sent off-site
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("omitting the link"));
  });

  it("warns about a scheme-less base instead of silently accepting it", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveRuntimeConfig({ ARGUS_CURATOR_BROWSER_URL: "curator:8101" }).curatorUrl).toBe("curator:8101");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("reads a pre-rename name only when it holds a path, and says so once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const c = resolveRuntimeConfig({ ARGUS_LENS_URL: "/api/lens/", ARGUS_MASK_URL: "/mask" });
    expect(c.lensUrl).toBe("/api/lens");
    expect(c.maskUrl).toBe("/mask");
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ARGUS_LENS_BROWSER_URL"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ARGUS_MASK_UI_URL"));
  });

  it("ignores a server URL or an empty value under a pre-rename name, and says so", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // The suite-wide peer URL (argus-cortex peers) is never the browser's base.
    const c = resolveRuntimeConfig({
      ARGUS_LENS_URL: "http://lens:8100",
      ARGUS_CURATOR_URL: "",
      ARGUS_PROOF_URL: "http://proof:8104",
      NEXT_PUBLIC_PROOF_URL: "https://proof.example",
      ARGUS_MASK_URL: "http://mask:8109",
    });
    expect(c.lensUrl).toBe("http://localhost:8100");
    expect(c.curatorUrl).toBe("http://localhost:8101");
    expect(c.proofUrl).toBe("https://proof.example");
    expect(c.maskUrl).toBe("");
    // Each is named, so a .env line left from before the rename is visible at startup, not only in the browser.
    expect(warn).toHaveBeenCalledTimes(4);
    for (const [old, now] of [
      ["ARGUS_LENS_URL", "ARGUS_LENS_BROWSER_URL"],
      ["ARGUS_CURATOR_URL", "ARGUS_CURATOR_BROWSER_URL"],
      ["ARGUS_PROOF_URL", "ARGUS_PROOF_BROWSER_URL"],
      ["ARGUS_MASK_URL", "ARGUS_MASK_UI_URL"],
    ]) {
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${old} is set but not used.*${now}`)));
    }
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no longer means same origin"));
  });

  it("prefers the new name over a path under the pre-rename one", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const c = resolveRuntimeConfig({
      ARGUS_FORGE_BROWSER_URL: "",
      ARGUS_FORGE_URL: "/api/forge",
      ARGUS_MASK_UI_URL: "http://localhost:8109",
      ARGUS_MASK_URL: "/mask",
    });
    expect(c.forgeUrl).toBe("");
    expect(c.maskUrl).toBe("http://localhost:8109");
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["live", "live"],
    ["LIVE", "live"],
    ["local", "live"],
    ["demo", "demo"],
  ])("maps UI mode %j to %j", (raw, mode) => {
    expect(resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: raw }).curatorUiMode).toBe(mode);
  });

  it("falls back to demo on an unknown mode, with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "prod" }).curatorUiMode).toBe("demo");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("does not let an empty runtime mode shadow a legacy live one", () => {
    const c = resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: " ", NEXT_PUBLIC_CURATOR_UI_MODE: "live" });
    expect(c.curatorUiMode).toBe("live");
  });
});

// #59: a public demo keeps curator on its sample while forge and proof call
// their read-only servers, so each stage can opt out of the curator mode.
describe("per-stage UI modes", () => {
  it("follow the curator mode when unset", () => {
    const c = resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "live" });
    expect([c.forgeUiMode, c.proofUiMode]).toEqual(["live", "live"]);
    const d = resolveRuntimeConfig({});
    expect([d.forgeUiMode, d.proofUiMode]).toEqual(["demo", "demo"]);
  });

  it("override it per stage, either way", () => {
    const c = resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "demo", ARGUS_PROOF_UI_MODE: "live", ARGUS_FORGE_UI_MODE: "local" });
    expect([c.curatorUiMode, c.forgeUiMode, c.proofUiMode]).toEqual(["demo", "live", "live"]);
    const d = resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "live", ARGUS_FORGE_UI_MODE: "demo" });
    expect([d.forgeUiMode, d.proofUiMode]).toEqual(["demo", "live"]);
  });

  it("treat an empty stage mode as unset", () => {
    expect(resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "live", ARGUS_PROOF_UI_MODE: " " }).proofUiMode).toBe("live");
  });

  it("warn under the stage's own name for an unknown value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveRuntimeConfig({ ARGUS_CURATOR_UI_MODE: "live", ARGUS_FORGE_UI_MODE: "prod" }).forgeUiMode).toBe("demo");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("ARGUS_FORGE_UI_MODE"));
    warn.mockRestore();
  });
});

describe("standalone UI links", () => {
  it("are empty unless configured, with no dev default", () => {
    const c = resolveRuntimeConfig({});
    expect([c.lightboxUrl, c.cullUrl, c.safelightUrl, c.sightlineUrl, c.maskUrl, c.assayUrl, c.puppetUiUrl]).toEqual(["", "", "", "", "", "", ""]);
    expect(resolveRuntimeConfig({ ARGUS_PUPPET_UI_URL: "http://localhost:3110/" }).puppetUiUrl).toBe("http://localhost:3110");
    expect(resolveRuntimeConfig({ ARGUS_ASSAY_URL: "http://localhost:3108/" }).assayUrl).toBe("http://localhost:3108");
    expect(resolveRuntimeConfig({ ARGUS_CULL_URL: "  " }).cullUrl).toBe("");
  });

  it("take an absolute URL or a path, without the trailing slash", () => {
    expect(resolveRuntimeConfig({ ARGUS_LIGHTBOX_URL: "https://lightbox.example/" }).lightboxUrl).toBe("https://lightbox.example");
    expect(resolveRuntimeConfig({ ARGUS_SAFELIGHT_URL: "/safelight/" }).safelightUrl).toBe("/safelight");
  });

  it("drop anything that isn't http(s) or a path", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveRuntimeConfig({ ARGUS_CULL_URL: "javascript:alert(1)" }).cullUrl).toBe("");
    expect(resolveRuntimeConfig({ ARGUS_CULL_URL: "cull:3020" }).cullUrl).toBe("");
    expect(warn).toHaveBeenCalledTimes(2);
    warn.mockRestore();
  });
});

describe("devMode", () => {
  it("is off by default and for anything but a truthy word", () => {
    expect(resolveRuntimeConfig({}).devMode).toBe(false);
    expect(resolveRuntimeConfig({ DEVMODE: "0" }).devMode).toBe(false);
    expect(resolveRuntimeConfig({ DEVMODE: "no" }).devMode).toBe(false);
  });

  it("reads DEVMODE and ARGUS_DEVMODE", () => {
    expect(resolveRuntimeConfig({ DEVMODE: "1" }).devMode).toBe(true);
    expect(resolveRuntimeConfig({ ARGUS_DEVMODE: "True" }).devMode).toBe(true);
  });

  it("lets ARGUS_DEVMODE turn off a shared DEVMODE, and ignores an empty one", () => {
    expect(resolveRuntimeConfig({ ARGUS_DEVMODE: "0", DEVMODE: "1" }).devMode).toBe(false);
    expect(resolveRuntimeConfig({ ARGUS_DEVMODE: " ", DEVMODE: "1" }).devMode).toBe(true);
  });
});

describe("runtimeConfigScript", () => {
  it("escapes < so a value cannot close the inline script tag", () => {
    const script = runtimeConfigScript(resolveRuntimeConfig({ ARGUS_LENS_BROWSER_URL: "/x</script><script>alert(1)" }));
    expect(script).not.toContain("</script>");
    expect(script.startsWith("window.__ARGUS_ENV__=")).toBe(true);
  });
});
