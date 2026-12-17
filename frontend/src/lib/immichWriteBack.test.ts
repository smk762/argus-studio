import { describe, expect, it } from "vitest";

import {
  DEFAULT_WRITE_BACK_MODE,
  LENS_DEFAULT_CATEGORY,
  WRITE_BACK_MODES,
  immichCategoryField,
  immichCategoryOptions,
  immichOutcome,
  overwriteQuestion,
  replacesPeoplesText,
} from "@/lib/immichWriteBack";
import { lensTokenHint } from "@/lib/lensApi";

describe("immich write-back modes (#356, lens ADR 0021)", () => {
  it("defaults to lens's own default and offers all three modes", () => {
    expect(DEFAULT_WRITE_BACK_MODE).toBe("refresh");
    expect(WRITE_BACK_MODES[0].value).toBe(DEFAULT_WRITE_BACK_MODE);
    expect(WRITE_BACK_MODES.map((m) => m.value).sort()).toEqual(["missing", "overwrite", "refresh"]);
  });

  it("asks first only when an overwrite actually writes back", () => {
    expect(replacesPeoplesText(true, "overwrite")).toBe(true);
    expect(replacesPeoplesText(false, "overwrite")).toBe(false);
    expect(replacesPeoplesText(true, "refresh")).toBe(false);
    expect(replacesPeoplesText(true, "missing")).toBe(false);
    expect(overwriteQuestion('"Holiday"')).toContain('"Holiday"');
  });
});

describe("immichOutcome", () => {
  it("reads a skip as a skip, with lens's reason, never as a blank caption", () => {
    expect(immichOutcome({ name: "a.jpg", skipped: "has a description lens did not write" })).toEqual({
      kind: "skipped",
      reason: "has a description lens did not write",
    });
    expect(immichOutcome({ name: "a.jpg", skipped: "" })).toMatchObject({ kind: "skipped" });
  });

  it("keeps the caption of a write-back that failed after captioning", () => {
    expect(immichOutcome({ name: "a.jpg", final_caption: "A dog.", error: "Immich 500" })).toEqual({
      kind: "failed",
      error: "Immich 500",
      caption: "A dog.",
    });
    expect(immichOutcome({ name: "a.jpg", error: "fetch failed" })).toEqual({ kind: "failed", error: "fetch failed" });
  });

  it("reads a plain line, an older lens's included, as captioned", () => {
    expect(immichOutcome({ name: "a.jpg", final_caption: "A dog." })).toEqual({ kind: "captioned", caption: "A dog." });
  });
});

describe("lensTokenHint", () => {
  it("names the variable for a refused or missing token, and nothing else", () => {
    expect(lensTokenHint(401, "bearer token required")).toContain("ARGUS_LENS_API_TOKEN");
    expect(lensTokenHint(503, "ARGUS_LENS_API_TOKEN is not configured, so this route is closed")).toContain("no ARGUS_LENS_API_TOKEN");
    expect(lensTokenHint(503, "GPU busy")).toBeNull();
    expect(lensTokenHint(400, "bad album")).toBeNull();
  });
});

describe("the Immich tab's category", () => {
  it("leaves the category to lens by default, so a description is sentences (lens 0.19.1)", () => {
    expect(immichCategoryField(LENS_DEFAULT_CATEGORY)).toEqual({});
    expect(immichCategoryField("identity")).toEqual({ target_category: "identity" });
  });

  it("offers lens's default first, then the page's categories", () => {
    const options = immichCategoryOptions([{ value: "identity", label: "Identity" }]);
    expect(options.map((o) => o.value)).toEqual([LENS_DEFAULT_CATEGORY, "identity"]);
  });
});
