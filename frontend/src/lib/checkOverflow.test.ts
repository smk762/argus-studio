import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Audit pack-argus-studio-eb5af253a6: check-overflow.mjs starts its navigation check on "/", and every path starts
// with "/", so a prefix test there could never see a full page load. It must judge with fullLoadProblem
// (scripts/navigation.mjs, tested in navigation.test.ts), which compares whole paths.
describe("check-overflow.mjs's navigation check", () => {
  const script = readFileSync(join(process.cwd(), "scripts/check-overflow.mjs"), "utf8");
  it("judges a full load by the whole path, not a prefix", () => {
    expect(script).toMatch(/fullLoadProblem\(r\.full, route, target,/);
    expect(script).not.toMatch(/\.pathname\.startsWith\(/);
  });
});
