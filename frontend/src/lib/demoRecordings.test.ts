import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { RECORDED_CAPTION } from "./lensSample";

// schema/demo.json records which package build made each recorded demo sample
// (argus-studio#170): its dev commit and the version at that commit. Each
// recording carries the version it was made with, and must agree with the
// record; a package with a wire pin must also agree with that pin, so the
// demo data and the generated types describe the same build.
interface DemoRecord {
  repo: string;
  branch: string;
  commit: string;
  version: string;
  recorded_at: string;
  recording: string;
}

const FRONTEND = join(__dirname, "..", "..");
const read = (path: string) => JSON.parse(readFileSync(join(FRONTEND, path), "utf8"));
const demo: Record<string, DemoRecord> = read("schema/demo.json");
const pins: Record<string, { version: string; commit: string }> = read("schema/pins.json");

/** The version each recording says it was made with. */
const recordedVersion: Record<string, () => string | undefined> = {
  lens: () => (RECORDED_CAPTION.metadata as Record<string, unknown>).lens_version as string | undefined,
  curator: () => read("public/curator-sample/recording.json").version,
};

// Bundled samples that don't follow their package's dev HEAD. ADR 0018 names each and says why.
const EXEMPT = ["atlas", "darkroom", "proof"];

/** The package of every bundled sample: public/demo/<pkg>/, public/<pkg>-sample/, lib/<pkg>Sample.ts, lib/<pkg>/sample.ts. */
function bundledSamples(): string[] {
  const lib = readdirSync(join(FRONTEND, "src", "lib"), { withFileTypes: true });
  return [
    ...readdirSync(join(FRONTEND, "public", "demo")),
    ...readdirSync(join(FRONTEND, "public")).flatMap((name) => /^(.+)-sample$/.exec(name)?.[1] ?? []),
    ...lib.flatMap((f) => /^(.+)Sample\.ts$/.exec(f.name)?.[1] ?? []),
    ...lib.filter((f) => f.isDirectory() && existsSync(join(f.parentPath, f.name, "sample.ts"))).map((f) => f.name),
  ];
}

const ADR = join(FRONTEND, "..", "docs/adr/0018-the-public-curator-sample-omits-real-people.md");

describe("demo recordings", () => {
  it("are every bundled sample but the exempt ones", () => {
    expect([...new Set(bundledSamples())].sort()).toEqual([...Object.keys(demo), ...EXEMPT].sort());
  });

  // The repo root is absent when only frontend/ is mounted; CI has it.
  it.skipIf(!existsSync(ADR))("ADR 0018 names each exempt sample and what the omission must leave true", () => {
    const adr = readFileSync(ADR, "utf8");
    for (const name of EXEMPT) expect(adr).toMatch(new RegExp(`^  - \`/${name}\` `, "m"));
    // The hand-edited scan keeps its record and pin, and the deleted files must be gone from the deploys.
    expect(adr).toContain("`demoRecordings.test.ts` must pass on the shipped bundle");
    expect(adr).toMatch(/thumbs\/handball_a\/01\.webp` .* must return 404/);
  });

  it("cover every recording Studio ships", () => {
    expect(Object.keys(demo).sort()).toEqual(Object.keys(recordedVersion).sort());
  });

  it.each(Object.entries(demo))("%s: the record names a dev commit and the version built from it", (name, rec) => {
    expect(rec.branch).toBe("dev");
    expect(rec.commit).toMatch(/^[0-9a-f]{40}$/);
    const local = rec.version.match(/^\d+\.\d+\.\d+(?:\.dev\d+\+g([0-9a-f]+))?$/);
    expect(local, `${name} version ${rec.version}`).not.toBeNull();
    if (local![1]) expect(rec.commit.startsWith(local![1])).toBe(true);
    expect(rec.recorded_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each(Object.entries(demo))("%s: the recording was made by the recorded build", (name, rec) => {
    expect(recordedVersion[name](), `${rec.recording} vs schema/demo.json`).toBe(rec.version);
  });

  it.each(Object.entries(demo).filter(([name]) => name in pins))(
    "%s: the recording and the wire pin describe the same build",
    (name, rec) => {
      expect(rec.commit, `schema/demo.json vs schema/pins.json for ${name}`).toBe(pins[name].commit);
      expect(rec.version).toBe(pins[name].version);
    },
  );
});
