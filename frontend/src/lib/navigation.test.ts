import { describe, expect, it } from "vitest";

import { fullLoadProblem } from "../../scripts/navigation.mjs";

// Audit pack-argus-studio-eb5af253a6: check-overflow.mjs starts on "/", which every path starts with.
describe("fullLoadProblem", () => {
  const base = "http://127.0.0.1:4173/";
  it("passes a client-side navigation: the last full load is still the start page", () => {
    expect(fullLoadProblem("http://127.0.0.1:4173/", "/", "/curate/", base)).toBeNull();
    expect(fullLoadProblem("http://127.0.0.1:4173/jobs", "/jobs/", "/curate/", base)).toBeNull();
  });

  it("refuses a full load of the target, from the root or a parent path", () => {
    expect(fullLoadProblem("http://127.0.0.1:4173/curate/", "/", "/curate/", base)).toMatch(/full page load/);
    expect(fullLoadProblem("http://127.0.0.1:4173/jobs/1/", "/jobs/", "/jobs/1/", base)).toMatch(/full page load/);
  });

  it("reports a missing timing entry instead of throwing", () => {
    expect(fullLoadProblem("", "/", "/curate/", base)).toMatch(/no navigation timing entry/);
  });
});
