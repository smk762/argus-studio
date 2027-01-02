import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExportResult } from "@/components/curator/types";
import {
  allowsDeleteAny,
  allowsExport,
  allowsMinorExposedDelete,
  allowsMove,
  captionExportRoot,
  exportedAbsPath,
  exportedRelPath,
  getWholeScan,
  manifestMajor,
  normalizeExportResult,
  speaksSupportedManifest,
  SUPPORTED_MANIFEST_MAJOR,
  thumbUrl,
  type Health,
} from "@/lib/curatorApi";

function result(overrides: Partial<ExportResult> = {}): ExportResult {
  return {
    manifest_path: "/out/manifest.jsonl",
    copied: 2,
    skipped: 0,
    dest: "/out/",
    mode: "copy",
    captioned: false,
    ...overrides,
  };
}

const health = (overrides: Partial<Health> = {}): Health => ({
  status: "ok",
  service: "argus-curator",
  version: "0.3.0",
  ...overrides,
});

describe("thumbUrl", () => {
  it("names the studio's own server, never curator, and carries the scan and the path only", () => {
    vi.stubEnv("ARGUS_CURATOR_API_TOKEN", "made-up-token");
    expect(thumbUrl("s1", "set/a&b.jpg")).toBe("/api/svc/curator/thumb?scan_id=s1&path=set%2Fa%26b.jpg");
    vi.unstubAllEnvs();
  });
});

describe("image delete capabilities", () => {
  it("allows any image only when the server says so", () => {
    expect(allowsDeleteAny(null)).toBeNull();
    expect(allowsDeleteAny(health())).toBe(false);
    expect(allowsDeleteAny(health({ delete_any: false }))).toBe(false);
    expect(allowsDeleteAny(health({ delete_any: true }))).toBe(true);
  });

  it("allows a minor-exposed image whenever the server advertises the field", () => {
    expect(allowsMinorExposedDelete(null)).toBeNull();
    expect(allowsMinorExposedDelete(health())).toBe(false);
    expect(allowsMinorExposedDelete(health({ delete_any: false }))).toBe(true);
    expect(allowsMinorExposedDelete(health({ delete_any: true }))).toBe(true);
  });
});

describe("manifestMajor", () => {
  it.each([
    ["2.1", 2],
    ["2", 2],
    ["10.0", 10],
    ["0.9", 0],
  ])("reads %j as %j", (version, major) => {
    expect(manifestMajor(version)).toBe(major);
  });

  // Same rule as argus-forge's string comparison: anything forge would refuse
  // must not read as a supported major here.
  it.each(["02.1", "2beta", " 2.1", "", "v2", "2 .1"])("refuses %j", (version) => {
    expect(manifestMajor(version)).toBeNull();
  });

  it.each([2.1, null, undefined, {}])("treats non-string %j as undeclared", (version) => {
    expect(manifestMajor(version)).toBeNull();
  });

  it("derives the supported major from the stamped version", () => {
    expect(SUPPORTED_MANIFEST_MAJOR).toBe(2);
  });
});

describe("normalizeExportResult", () => {
  it("passes a 2.1 result through untouched", () => {
    const n = normalizeExportResult(
      result({
        manifest_version: "2.1",
        exported_paths: { "a/x.jpg": "a/x.jpg" },
        exported_abs_paths: { "a/x.jpg": "/out/a/x.jpg" },
      }),
    );
    expect(n.manifestGap).toBeNull();
    expect(n.exported_paths).toEqual({ "a/x.jpg": "a/x.jpg" });
    expect(n.exported_abs_paths).toEqual({ "a/x.jpg": "/out/a/x.jpg" });
  });

  it("accepts an undeclared 2.0 result by the presence of exported_paths", () => {
    const n = normalizeExportResult(result({ exported_paths: { "x.jpg": "x.jpg" } }));
    expect(n.manifestGap).toBeNull();
    expect(n.exported_abs_paths).toEqual({});
  });

  it("keeps an empty 2.0 map empty — presence, not emptiness, marks 2.x", () => {
    const n = normalizeExportResult(result({ copied: 0, exported_paths: {} }));
    expect(n.manifestGap).toBeNull();
    expect(n.exported_paths).toEqual({});
  });

  it("refuses a pre-2.0 result instead of reconstructing locators", () => {
    const n = normalizeExportResult(result({ selected_rel_paths: ["x.jpg"] }));
    expect(n.manifestGap).toMatch(/predates manifest 2\.0/);
    expect(n.exported_paths).toEqual({});
    expect(n.exported_abs_paths).toEqual({});
  });

  it("refuses an unsupported major even when it carries paths", () => {
    const n = normalizeExportResult(
      result({ manifest_version: "3.0", exported_paths: { "x.jpg": "x.jpg" } }),
    );
    expect(n.manifestGap).toMatch(/manifest 3\.0/);
    expect(n.exported_paths).toEqual({});
  });

  // Audit pack-argus-studio-4193b5ec2c: only an omitted version is legacy, as speaksSupportedManifest rules.
  it.each(["v2", "02.1", "garbage", ""])("refuses a declared but malformed version %j even with paths", (v) => {
    const n = normalizeExportResult(result({ manifest_version: v, exported_paths: { "x.jpg": "x.jpg" } }));
    expect(n.manifestGap).toMatch(/neither this app nor argus-forge can read/);
    expect(n.exported_paths).toEqual({});
  });

  it("still takes an omitted or null version as 2.0 by its paths", () => {
    expect(normalizeExportResult(result({ manifest_version: null as never, exported_paths: { "x.jpg": "x.jpg" } })).manifestGap).toBeNull();
  });
});

describe("exported locators", () => {
  const n = normalizeExportResult(
    result({
      manifest_version: "2.1",
      dest: "/out/",
      exported_paths: { "a.jpg": "a.jpg", "b.jpg": "sub/b-1f2e.jpg", "empty.jpg": "" },
      exported_abs_paths: { "a.jpg": "/elsewhere/a.jpg", "empty.jpg": "" },
    }),
  );

  it("prefers the server's absolute path", () => {
    expect(exportedAbsPath(n, "a.jpg")).toBe("/elsewhere/a.jpg");
  });

  it("falls back to joining dest onto the rel locator (2.0 servers)", () => {
    expect(exportedAbsPath(n, "b.jpg")).toBe("/out/sub/b-1f2e.jpg");
  });

  it("reports an untransferred file as null", () => {
    expect(exportedAbsPath(n, "missing.jpg")).toBeNull();
    expect(exportedRelPath(n, "missing.jpg")).toBeNull();
  });

  it("treats empty-string locators as absent, never as the export dir", () => {
    expect(exportedRelPath(n, "empty.jpg")).toBeNull();
    expect(exportedAbsPath(n, "empty.jpg")).toBeNull();
  });
});

describe("curator capabilities", () => {
  it("is unknown while /health is loading or failed", () => {
    expect(allowsMove(null)).toBeNull();
    expect(allowsExport(null)).toBeNull();
    expect(speaksSupportedManifest(null)).toBeNull();
  });

  it("reads allow_move, with legacy servers permissive", () => {
    expect(allowsMove(health({ allow_move: false }))).toBe(false);
    expect(allowsMove(health({ allow_move: true }))).toBe(true);
    expect(allowsMove(health())).toBe(true);
  });

  it("refuses export only on an explicitly null export_root", () => {
    expect(allowsExport(health({ export_root: null }))).toBe(false);
    expect(allowsExport(health({ export_root: "/data/out" }))).toBe(true);
    expect(allowsExport(health())).toBe(true);
  });

  it("checks the advertised manifest major before a destructive export", () => {
    expect(speaksSupportedManifest(health({ manifest_version: "2.1" }))).toBe(true);
    expect(speaksSupportedManifest(health({ manifest_version: "3.0" }))).toBe(false);
    expect(speaksSupportedManifest(health())).toBe(true);
    // Declared but unparseable is not the same as absent: it must not pass.
    for (const bad of ["garbage", "02.1", "v2", ""]) {
      expect(speaksSupportedManifest(health({ manifest_version: bad }))).toBe(false);
    }
  });
});

describe("captionExportRoot", () => {
  it("points lens at the export for copy and move", () => {
    expect(captionExportRoot({ dest: "/data/out/a", mode: "copy" })).toBe("/data/out/a");
    expect(captionExportRoot({ dest: "/data/out/a", mode: "move" })).toBe("/data/out/a");
  });

  it("leaves a symlink export on abs_path, since lens would refuse the resolved link", () => {
    expect(captionExportRoot({ dest: "/data/out/a", mode: "symlink" })).toBeUndefined();
  });
});

// Audit pack-argus-studio-96078239c0: a reopened scan must carry every row, since nothing pages the grid.
describe("getWholeScan", () => {
  afterEach(() => vi.unstubAllGlobals());

  const serve = (total: number) => {
    const limits: number[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      const limit = Number(new URL(url, "http://curator").searchParams.get("limit"));
      limits.push(limit);
      const results = Array.from({ length: Math.min(limit, total) }, (_, i) => ({ rel_path: `${i}.jpg` }));
      return { ok: true, json: async () => ({ scan_id: "s1", total, results }) };
    });
    return limits;
  };

  it("asks again at the scan's total when the first page is short", async () => {
    const limits = serve(10003);
    const scan = await getWholeScan("s1");
    expect(scan.results).toHaveLength(10003);
    expect(limits).toEqual([10000, 10003]);
  });

  it("refuses a speech scan, which has clips and no image rows", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ scan_id: "s2", total: 0, results: [], clips: [{}], target_profile: { modality: "speech", target_category: "voice" } }),
    }));
    await expect(getWholeScan("s2")).rejects.toThrow("Scan s2 is a speech scan");
  });

  it("takes an image scan from a curator that sends no modality", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ scan_id: "s3", total: 0, results: [], target_profile: { target_category: "identity" } }),
    }));
    expect((await getWholeScan("s3")).scan_id).toBe("s3");
  });

  it("takes a scan that fits the first page in one request", async () => {
    const limits = serve(3);
    expect((await getWholeScan("s1")).results).toHaveLength(3);
    expect(limits).toHaveLength(1);
  });
});
