import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sampleThumb } from "./curatorSample";

const publicDir = fileURLToPath(new URL("../../public", import.meta.url));
const scan = JSON.parse(readFileSync(`${publicDir}/curator-sample/scan.json`, "utf8")) as {
  total: number;
  passed: number;
  rejected: number;
  duplicates: number;
  returned: number;
  results: {
    rel_path: string;
    passed: boolean;
    is_duplicate: boolean;
    pose_check: string | null;
    pose_cluster: number | null;
    faces: { cluster_id: string | null }[];
  }[];
  face_clusters?: { cluster_id: string; size: number; representative_rel_path: string }[];
  pose: {
    posed: number;
    usable: number;
    diversity: number | null;
    largest_cluster_share: number;
    clusters: { id: number; size: number; share: number; medoid_rel_path: string | null }[];
    stale: boolean;
  };
};

/** How many of `keys` hold each value, nulls left out. */
function count<K>(keys: (K | null)[]): Map<K, number> {
  const out = new Map<K, number>();
  for (const key of keys) if (key !== null) out.set(key, (out.get(key) ?? 0) + 1);
  return out;
}

describe("sampleThumb", () => {
  it("maps a scanned path to its bundled WebP and size", () => {
    expect(sampleThumb("synthetic/personA/A_cafe.jpg")).toEqual({
      src: "/curator-sample/thumbs/synthetic/personA/A_cafe.webp",
      width: 263,
      height: 384,
    });
  });

  it("returns null for a path outside the sample", () => {
    expect(sampleThumb("elsewhere/x.jpg")).toBeNull();
    expect(sampleThumb("constructor")).toBeNull();
  });

  it("ships no photograph of a real athlete", () => {
    for (const row of scan.results) {
      expect(row.rel_path.startsWith("synthetic/"), row.rel_path).toBe(true);
    }
    for (const cluster of scan.face_clusters ?? []) {
      expect(cluster.representative_rel_path.startsWith("synthetic/")).toBe(true);
    }
  });

  it("has a bundled thumbnail for every image in the recorded scan", () => {
    expect(scan.results).toHaveLength(scan.total);
    for (const row of scan.results) {
      const thumb = sampleThumb(row.rel_path);
      expect(thumb, row.rel_path).not.toBeNull();
      expect(existsSync(`${publicDir}${decodeURIComponent(thumb!.src)}`), row.rel_path).toBe(true);
    }
  });
});

// ADR 0018: rows were dropped from the recording, so nothing scan-level may still count or measure them.
describe("the shipped scan's own numbers", () => {
  const rows = scan.results;

  it("counts the rows it ships", () => {
    expect(scan.returned).toBe(rows.length);
    expect(scan.passed).toBe(rows.filter((r) => r.passed).length);
    expect(scan.rejected).toBe(rows.filter((r) => !r.passed).length);
    expect(scan.duplicates).toBe(rows.filter((r) => r.is_duplicate).length);
    const faces = count(rows.flatMap((r) => r.faces.map((f) => f.cluster_id)));
    expect(new Map(scan.face_clusters?.map((c) => [c.cluster_id, c.size]))).toEqual(faces);
  });

  it("counts its pose clusters from the rows it ships", () => {
    const { pose } = scan;
    const sizes = count(rows.map((r) => r.pose_cluster));
    const usable = rows.filter((r) => r.pose_check === "ok").length;
    expect(pose.posed).toBe(rows.filter((r) => r.pose_check !== null).length);
    expect(pose.usable).toBe(usable);
    expect(new Map(pose.clusters.map((c) => [c.id, c.size]))).toEqual(sizes);
    for (const c of pose.clusters) {
      expect(c.share, `cluster ${c.id}`).toBeCloseTo(c.size / usable, 4);
      if (c.medoid_rel_path !== null) expect(rows.map((r) => r.rel_path)).toContain(c.medoid_rel_path);
    }
    expect(pose.largest_cluster_share).toBe(Math.max(...pose.clusters.map((c) => c.share)));
  });

  it("ships no pose diversity measured with the omitted rows", () => {
    // Curator can't recompute diversity after rows are dropped, and marks the scan stale.
    expect(scan.pose.stale).toBe(true);
    expect(scan.pose.diversity).toBeNull();
  });

  it("bundles no thumbnail but its rows'", () => {
    const dir = `${publicDir}/curator-sample/thumbs`;
    const bundled = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((f) => !f.isDirectory())
      .map((f) => `${f.parentPath}/${f.name}`.slice(publicDir.length));
    const listed = rows.map((r) => decodeURIComponent(sampleThumb(r.rel_path)!.src));
    expect(bundled.sort()).toEqual(listed.sort());
  });
});
