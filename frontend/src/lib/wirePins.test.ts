import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";

import { releaseOf, versionFrom } from "../../scripts/release-version.mjs";
import { generate } from "../../scripts/wire-types.mjs";

// schema/pins.json: each wire schema follows its package's dev HEAD (argus-studio#170).
interface Pin {
  repo: string;
  branch: string;
  commit: string;
  version: string;
  path?: string;
  dest?: string;
  sha256?: string;
  files?: Record<string, string>;
  kind?: "fixture";
}

const pins: Record<string, Pin> = JSON.parse(
  readFileSync(join(__dirname, "..", "..", "schema", "pins.json"), "utf8"),
);

describe("wire pins", () => {
  it.each(Object.entries(pins))("%s records a dev commit and the version built from it", (service, pin) => {
    expect(pin.branch).toBe("dev");
    expect(pin.commit).toMatch(/^[0-9a-f]{40}$/);
    if (pin.files) {
      expect(Object.keys(pin.files).length).toBeGreaterThan(0);
      for (const hash of Object.values(pin.files)) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    } else {
      expect(pin.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
    // At a tag the version is the release itself; otherwise its local part names the commit.
    const local = pin.version.match(/^\d+\.\d+\.\d+(?:\.dev\d+\+g([0-9a-f]+))?$/);
    expect(local, `${service} version ${pin.version}`).not.toBeNull();
    if (local![1]) expect(pin.commit.startsWith(local![1])).toBe(true);
    if (pin.kind === "fixture") return; // a data file: pulled and sha-checked, no generated types
    const generated = readFileSync(join(__dirname, "generated", `${service}.ts`), "utf8");
    expect(generated.split("\n")[0]).toContain(`${pin.repo}@${pin.commit.slice(0, 7)} (${pin.version})`);
  });
});

describe("pinned files", () => {
  it.each(Object.entries(pins))("%s names the file(s) its sha256 covers", (_service, pin) => {
    if (pin.files) {
      expect(pin.dest).toBeTruthy();
      for (const [rel, expected] of Object.entries(pin.files)) {
        expect(rel).toMatch(/\.json$/);
        const copy = readFileSync(join(__dirname, "..", "..", pin.dest!, rel));
        expect(createHash("sha256").update(copy).digest("hex"), rel).toBe(expected);
      }
      return;
    }
    expect(pin.path).toMatch(/\.json$/);
    const copy = readFileSync(join(__dirname, "..", "..", "schema", basename(pin.path!)));
    expect(createHash("sha256").update(copy).digest("hex")).toBe(pin.sha256);
  });
});

describe("generate", () => {
  const pin = { repo: "smk762/argus-x", commit: "0123456789", version: "1.0.0" };
  const field = { title: "Run Id", type: "string" };

  it("types a model Pydantic writes as the root, with no $defs", async () => {
    const flat = { title: "RunReport", type: "object", properties: { run_id: field }, required: ["run_id"] };
    const out = await generate("x", pin, JSON.stringify(flat));
    expect(out).toMatch(/export interface RunReport \{\s*run_id: string;\s*\}/);
  });

  it("types a root model beside the ones it nests", async () => {
    const schema = {
      $defs: { Row: { title: "Row", type: "object", properties: { run_id: field }, required: ["run_id"] } },
      title: "Report",
      type: "object",
      properties: { rows: { type: "array", items: { $ref: "#/$defs/Row" } } },
      required: ["rows"],
    };
    const out = await generate("x", pin, JSON.stringify(schema));
    expect(out).toMatch(/export interface Row \{/);
    expect(out).toMatch(/export interface Report \{\s*rows: Row\[\];\s*\}/);
  });

  it("refuses a schema with no model in it", async () => {
    await expect(generate("x", pin, "{}")).rejects.toThrow("x's schema defines no model");
  });
});

describe("releaseOf", () => {
  // dev: a1 <- a2 <- a3 (HEAD). v0.2.0 is a merge on main whose second parent is a2.
  const history = new Set(["a1", "a2", "a3"]);
  const isAncestor = (c: string) => history.has(c);

  it("counts a release tagged on a merge into main by its second parent", () => {
    const tags = [
      { tag: "v0.2.0", commit: "m1", released: ["m1", "a2"] },
      { tag: "v0.1.1", commit: "a1", released: ["a1"] },
    ];
    expect(releaseOf(tags, isAncestor)).toEqual({ tag: "v0.2.0", base: "a2" });
  });

  it("falls back to an older tag in dev's own history", () => {
    const tags = [
      { tag: "v0.3.0", commit: "m9", released: ["m9", "z9"] },
      { tag: "v0.1.1", commit: "a1", released: ["a1"] },
    ];
    expect(releaseOf(tags, isAncestor)).toEqual({ tag: "v0.1.1", base: "a1" });
  });

  it("returns null with no release behind the commit", () => {
    expect(releaseOf([{ tag: "v9.0.0", commit: "x", released: ["x"] }], isAncestor)).toBeNull();
  });
});

describe("versionFrom", () => {
  it("is the tag itself at distance 0, else the next patch's dev release", () => {
    expect(versionFrom("v0.2.0", 0, "abc1234")).toBe("0.2.0");
    expect(versionFrom("v0.2.0", 25, "44e7e6b00")).toBe("0.2.1.dev25+g44e7e6b00");
  });
});
