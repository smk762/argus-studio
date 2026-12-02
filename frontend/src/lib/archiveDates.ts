/**
 * The archive browser's date filters (#297, argus-quarry#19). Quarry indexes
 * four date-like fields, each from a different source, and its facets name the
 * source of each (`date_sources`). Every filter is labelled by that source and
 * shown only where the archive has values for it: Megalith has no CLIP scores
 * and PD12M no upload year.
 *
 * - `year`: the first year a caption mentions (caption).
 * - `clip_era` / `clip_kind`: CLIP zero-shot estimates with confidences (PD12M).
 * - `upload_year`: when the photo was uploaded to Flickr, never when it was taken (Megalith).
 * - `museum_year_*`: the Met's catalogue date for the object (PD12M items matched to it).
 */
import type { ArchiveFacets, ArchiveItem, ArchiveQuery } from "@/lib/galleryApi";

/** What each of quarry's `date_sources` values means, as a filter label. */
export const DATE_SOURCE_LABELS: Readonly<Record<string, string>> = {
  caption: "year mentioned in caption",
  "clip-zero-shot": "estimated by CLIP",
  "flickr-upload": "uploaded to Flickr",
  "museum-catalogue": "museum catalogue date",
};

export type DateField = "year" | "clip_era" | "clip_kind" | "upload_year" | "museum_year";

/** The source each field has when a quarry's facets don't say (they all name it since quarry#19). */
const DEFAULT_SOURCE: Readonly<Record<DateField, string>> = {
  year: "caption",
  clip_era: "clip-zero-shot",
  clip_kind: "clip-zero-shot",
  upload_year: "flickr-upload",
  museum_year: "museum-catalogue",
};

/**
 * A field's label, from the source the archive's facets give for it. An unknown
 * source is shown as itself, so a filter is never just "year".
 */
export function dateLabel(facets: ArchiveFacets | null, field: DateField): string {
  const source = facets?.date_sources?.[field] ?? DEFAULT_SOURCE[field];
  return DATE_SOURCE_LABELS[source] ?? `year (${source})`;
}

/** Which date filters the archive has values for. */
export function dateFiltersShown(facets: ArchiveFacets | null): { caption: boolean; clip: boolean; upload: boolean; museum: boolean } {
  return {
    caption: (facets?.dated ?? 0) > 0,
    clip: (facets?.clip_scored ?? 0) > 0,
    upload: (facets?.upload_dated ?? 0) > 0,
    museum: (facets?.museum_dated ?? 0) > 0,
  };
}

/** quarry's CLIP eras (`argus_quarry.archives.era.ERAS`), as the browser shows them. */
export const CLIP_ERA_LABELS: Readonly<Record<string, string>> = {
  pre1800: "before 1800",
  "1800s": "1800s",
  "1900-1945": "1900–1945",
  "1946-1979": "1946–1979",
  // Quarry's film/digital check found this bucket mostly digital below 0.7: it means "looks older".
  "1980-1999": "1980–1999 (looks older)",
  "2000-now": "2000 on",
};

export const CLIP_KIND_LABELS: Readonly<Record<string, string>> = {
  photo: "photograph",
  artwork: "artwork",
  document: "document",
};

/** The confidence floors offered for a CLIP filter. */
export const CONFIDENCE_FLOORS = ["0.5", "0.7", "0.9"] as const;

/** Where quarry says how far to trust each CLIP bucket. */
export const ERA_CALIBRATION_URL = "https://github.com/smk762/argus-quarry/blob/dev/docs/era-calibration.md";

/** The date filters' part of the browser form: text, as the inputs hold it. */
export interface DateForm {
  yearMin: string;
  yearMax: string;
  clipEra: string;
  clipEraMinConf: string;
  clipKind: string;
  clipKindMinConf: string;
  uploadMin: string;
  uploadMax: string;
  museumMin: string;
  museumMax: string;
}

export const EMPTY_DATES: DateForm = {
  yearMin: "",
  yearMax: "",
  clipEra: "",
  clipEraMinConf: "",
  clipKind: "",
  clipKindMinConf: "",
  uploadMin: "",
  uploadMax: "",
  museumMin: "",
  museumMax: "",
};

/**
 * The digital-photo preset quarry measured: 55 of 55 digital against EXIF, and
 * at least 92% in the worst case (quarry `docs/film-digital/README.md`).
 */
export const DIGITAL_PHOTO_PRESET: Partial<DateForm> = { clipKind: "photo", clipEra: "2000-now", clipEraMinConf: "0.7" };

/** A whole year (negative is BCE), or undefined for an empty or malformed field. */
export function yearValue(v: string): number | undefined {
  const text = v.trim();
  if (!/^-?\d+$/.test(text)) return undefined;
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : undefined;
}

function confidence(v: string): number | undefined {
  const n = Number(v);
  return v !== "" && n >= 0 && n <= 1 ? n : undefined;
}

/** The date form as query fields; a confidence floor goes only with its filter. */
export function dateQuery(f: DateForm): Pick<
  ArchiveQuery,
  | "year_min"
  | "year_max"
  | "clip_eras"
  | "clip_era_min_conf"
  | "clip_kinds"
  | "clip_kind_min_conf"
  | "upload_year_min"
  | "upload_year_max"
  | "museum_year_min"
  | "museum_year_max"
> {
  return {
    year_min: yearValue(f.yearMin),
    year_max: yearValue(f.yearMax),
    clip_eras: f.clipEra ? [f.clipEra] : undefined,
    clip_era_min_conf: f.clipEra ? confidence(f.clipEraMinConf) : undefined,
    clip_kinds: f.clipKind ? [f.clipKind] : undefined,
    clip_kind_min_conf: f.clipKind ? confidence(f.clipKindMinConf) : undefined,
    upload_year_min: yearValue(f.uploadMin),
    upload_year_max: yearValue(f.uploadMax),
    museum_year_min: yearValue(f.museumMin),
    museum_year_max: yearValue(f.museumMax),
  };
}

/** Whether the form holds exactly the digital-photo preset's CLIP choices. */
export function isDigitalPreset(f: DateForm): boolean {
  return Object.entries(DIGITAL_PHOTO_PRESET).every(([k, v]) => f[k as keyof DateForm] === v);
}

/**
 * The form change for picking a CLIP kind or era: emptying one empties its
 * confidence floor too, whose control hides with it, so a stale floor can't
 * come back unseen with the next pick (audit pack-argus-studio-aeca5f7e98).
 */
export function pickClip(field: "clipKind" | "clipEra", value: string): Partial<DateForm> {
  if (value) return { [field]: value };
  return field === "clipKind" ? { clipKind: "", clipKindMinConf: "" } : { clipEra: "", clipEraMinConf: "" };
}

/** Toggles the digital-photo preset: off clears both CLIP filters and their floors. */
export function toggleDigitalPreset(f: DateForm): Partial<DateForm> {
  return isDigitalPreset(f) ? { ...pickClip("clipKind", ""), ...pickClip("clipEra", "") } : DIGITAL_PHOTO_PRESET;
}

/** quarry's museum codes (`argus_quarry.archives.museum`). */
const MUSEUM_NAMES: Readonly<Record<string, string>> = { met: "the Met" };

function percent(conf: number | null | undefined): string {
  return conf == null ? "" : `, ${Math.round(conf * 100)}%`;
}

function era(year: number): string {
  return year < 0 ? `${-year} BCE` : String(year);
}

/** An item's dates for the detail view, each labelled by its source. The caption year is shown with the other caption cues. */
export function itemDateRows(item: ArchiveItem): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const clip = [
    item.clip_kind && `${CLIP_KIND_LABELS[item.clip_kind] ?? item.clip_kind}${percent(item.clip_kind_conf)}`,
    item.clip_era && `${CLIP_ERA_LABELS[item.clip_era] ?? item.clip_era}${percent(item.clip_era_conf)}`,
  ].filter(Boolean);
  if (clip.length) rows.push({ label: "CLIP estimate", value: clip.join(" · ") });
  if (item.upload_year != null) rows.push({ label: "Uploaded", value: `${item.upload_year} (to Flickr, not when taken)` });
  const span =
    item.museum_year_begin != null
      ? item.museum_year_end != null && item.museum_year_end !== item.museum_year_begin
        ? `${era(item.museum_year_begin)}–${era(item.museum_year_end)}`
        : era(item.museum_year_begin)
      : null;
  const museumDate = item.museum_date || span;
  if (museumDate) {
    const museum = item.museum ? (MUSEUM_NAMES[item.museum] ?? item.museum) : null;
    rows.push({ label: "Catalogue", value: museum ? `${museumDate} (${museum})` : museumDate });
  }
  return rows;
}
