import { describe, expect, it } from "vitest";

import {
  DIGITAL_PHOTO_PRESET,
  EMPTY_DATES,
  dateFiltersShown,
  dateLabel,
  dateQuery,
  isDigitalPreset,
  pickClip,
  toggleDigitalPreset,
  itemDateRows,
  yearValue,
} from "@/lib/archiveDates";
import { archiveParams, type ArchiveFacets, type ArchiveItem } from "@/lib/galleryApi";

const base: ArchiveFacets = { total: 10, sized: 10, n_collections: 1, collections: [], licences: [], mimes: [] };
const SOURCES = {
  year: "caption",
  clip_era: "clip-zero-shot",
  clip_kind: "clip-zero-shot",
  upload_year: "flickr-upload",
  museum_year: "museum-catalogue",
};

// #297: every date filter names where its dates come from; none is a bare "Year".
describe("dateLabel", () => {
  it("labels each field by the source the facets give", () => {
    const facets = { ...base, date_sources: SOURCES };
    expect(dateLabel(facets, "year")).toBe("year mentioned in caption");
    expect(dateLabel(facets, "clip_era")).toBe("estimated by CLIP");
    expect(dateLabel(facets, "upload_year")).toBe("uploaded to Flickr");
    expect(dateLabel(facets, "museum_year")).toBe("museum catalogue date");
  });

  it("falls back to each field's own source, and names an unknown one", () => {
    expect(dateLabel(base, "year")).toBe("year mentioned in caption");
    expect(dateLabel({ ...base, date_sources: { year: "exif" } }, "year")).toBe("year (exif)");
  });
});

describe("dateFiltersShown", () => {
  it("shows a filter only where the archive has values for it", () => {
    const megalith = { ...base, dated: 5, upload_dated: 9, clip_scored: 0, museum_dated: 0 };
    expect(dateFiltersShown(megalith)).toEqual({ caption: true, clip: false, upload: true, museum: false });
    const pd12m = { ...base, dated: 5, clip_scored: 7, museum_dated: 2 };
    expect(dateFiltersShown(pd12m)).toEqual({ caption: true, clip: true, upload: false, museum: true });
  });

  it("shows none for an older quarry or no facets", () => {
    expect(dateFiltersShown(base)).toEqual({ caption: false, clip: false, upload: false, museum: false });
    expect(dateFiltersShown(null)).toEqual({ caption: false, clip: false, upload: false, museum: false });
  });
});

describe("yearValue", () => {
  it("takes a whole year, BCE included", () => {
    expect(yearValue(" 1850 ")).toBe(1850);
    expect(yearValue("-500")).toBe(-500);
  });

  it("drops an empty, fractional or malformed field", () => {
    for (const raw of ["", " ", "18.5", "1e3", "abc", "--5"]) expect(yearValue(raw)).toBeUndefined();
  });
});

describe("dateQuery", () => {
  it("sends nothing for an empty form", () => {
    expect(Object.values(dateQuery(EMPTY_DATES)).every((v) => v === undefined)).toBe(true);
  });

  it("maps each filter onto quarry's field", () => {
    const q = dateQuery({
      ...EMPTY_DATES,
      yearMin: "1900",
      clipEra: "1900-1945",
      clipEraMinConf: "0.7",
      clipKind: "photo",
      clipKindMinConf: "0.9",
      uploadMax: "2010",
      museumMin: "-300",
    });
    expect(q).toMatchObject({
      year_min: 1900,
      clip_eras: ["1900-1945"],
      clip_era_min_conf: 0.7,
      clip_kinds: ["photo"],
      clip_kind_min_conf: 0.9,
      upload_year_max: 2010,
      museum_year_min: -300,
    });
  });

  it("sends a confidence floor only with its filter", () => {
    const q = dateQuery({ ...EMPTY_DATES, clipEraMinConf: "0.7", clipKindMinConf: "0.9" });
    expect(q.clip_era_min_conf).toBeUndefined();
    expect(q.clip_kind_min_conf).toBeUndefined();
  });
});

describe("the digital-photo preset", () => {
  it("is quarry's measured query", () => {
    const form = { ...EMPTY_DATES, ...DIGITAL_PHOTO_PRESET };
    expect(isDigitalPreset(form)).toBe(true);
    const p = archiveParams(dateQuery(form));
    expect(p.toString()).toBe("clip_era=2000-now&clip_era_min_conf=0.7&clip_kind=photo");
  });

  it("is off once any of its choices changes", () => {
    expect(isDigitalPreset({ ...EMPTY_DATES, ...DIGITAL_PHOTO_PRESET, clipEraMinConf: "0.5" })).toBe(false);
    expect(isDigitalPreset(EMPTY_DATES)).toBe(false);
  });
});

// Audit pack-argus-studio-aeca5f7e98: a floor goes when its kind or era does.
describe("pickClip and toggleDigitalPreset", () => {
  it("empties the floor with its kind or era, and keeps it while one is picked", () => {
    expect(pickClip("clipKind", "")).toEqual({ clipKind: "", clipKindMinConf: "" });
    expect(pickClip("clipEra", "")).toEqual({ clipEra: "", clipEraMinConf: "" });
    expect(pickClip("clipKind", "photo")).toEqual({ clipKind: "photo" });
    expect(pickClip("clipEra", "1980-1999")).toEqual({ clipEra: "1980-1999" });
  });

  it("toggles the preset off with both floors cleared", () => {
    const on = { ...EMPTY_DATES, ...DIGITAL_PHOTO_PRESET, clipKindMinConf: "0.9" };
    expect(toggleDigitalPreset(on)).toEqual({ clipKind: "", clipKindMinConf: "", clipEra: "", clipEraMinConf: "" });
    expect(toggleDigitalPreset(EMPTY_DATES)).toEqual(DIGITAL_PHOTO_PRESET);
  });
});

describe("archiveParams", () => {
  it("sends the date filters under quarry's GET names", () => {
    const p = archiveParams({
      clip_eras: ["1800s", "pre1800"],
      clip_kinds: ["artwork"],
      upload_year_min: 2005,
      upload_year_max: 2012,
      museum_year_min: -100,
      museum_year_max: 200,
    });
    expect(Object.fromEntries(p)).toEqual({
      clip_era: "1800s,pre1800",
      clip_kind: "artwork",
      upload_year_min: "2005",
      upload_year_max: "2012",
      museum_year_min: "-100",
      museum_year_max: "200",
    });
  });
});

describe("itemDateRows", () => {
  const item: ArchiveItem = { id: "a", url: "", thumb_url: null, source_url: "", caption: null, width: null, height: null, licence: "CC0", collection: null, mime: null };

  it("shows nothing for an item with no dates", () => {
    expect(itemDateRows(item)).toEqual([]);
  });

  it("labels each date by its source, with CLIP's confidence", () => {
    const rows = itemDateRows({
      ...item,
      clip_kind: "photo",
      clip_kind_conf: 0.934,
      clip_era: "1980-1999",
      clip_era_conf: 0.61,
      upload_year: 2009,
      museum: "met",
      museum_date: "ca. 1850",
      museum_year_begin: 1845,
      museum_year_end: 1855,
    });
    expect(rows).toEqual([
      { label: "CLIP estimate", value: "photograph, 93% · 1980–1999 (looks older), 61%" },
      { label: "Uploaded", value: "2009 (to Flickr, not when taken)" },
      { label: "Catalogue", value: "ca. 1850 (the Met)" },
    ]);
  });

  it("writes a catalogue span from its years when the record gives no date text", () => {
    expect(itemDateRows({ ...item, museum_year_begin: -200, museum_year_end: -100 })).toEqual([
      { label: "Catalogue", value: "200 BCE–100 BCE" },
    ]);
    expect(itemDateRows({ ...item, museum_year_begin: 1700, museum_year_end: 1700 })[0].value).toBe("1700");
  });
});
