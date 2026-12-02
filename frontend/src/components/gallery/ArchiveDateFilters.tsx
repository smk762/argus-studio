"use client";

import type { ArchiveFacets } from "@/lib/galleryApi";
import {
  CLIP_ERA_LABELS,
  CLIP_KIND_LABELS,
  CONFIDENCE_FLOORS,
  DIGITAL_PHOTO_PRESET,
  ERA_CALIBRATION_URL,
  dateFiltersShown,
  dateLabel,
  isDigitalPreset,
  type DateForm,
} from "@/lib/archiveDates";
import { Info } from "@/components/Tooltip";

const selectClass =
  "cursor-pointer rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-accent-amber/50 focus:outline-none";
const inputClass =
  "rounded-lg border border-border bg-surface px-3 py-2 text-xs text-foreground placeholder:text-muted/60 focus:border-accent-amber/50 focus:outline-none";

function compact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}k`;
  return String(n);
}

/** A from–to year pair. Typing doesn't search; leaving the field does. */
function YearRange({
  label,
  info,
  min,
  max,
  range,
  count,
  onType,
  onCommit,
}: {
  label: string;
  info: string;
  min: string;
  max: string;
  range: [number, number] | null | undefined;
  count: number;
  onType: (next: { min?: string; max?: string }) => void;
  onCommit: () => void;
}) {
  return (
    <span className="flex items-center gap-1 text-xs text-muted">
      {label}
      <Info text={info} />
      <input
        value={min}
        onChange={(e) => onType({ min: e.target.value })}
        onBlur={onCommit}
        placeholder={String(range?.[0] ?? "from")}
        inputMode="numeric"
        aria-label={`${label}, from`}
        className={`${inputClass} w-20`}
      />
      –
      <input
        value={max}
        onChange={(e) => onType({ max: e.target.value })}
        onBlur={onCommit}
        placeholder={String(range?.[1] ?? "to")}
        inputMode="numeric"
        aria-label={`${label}, to`}
        className={`${inputClass} w-20`}
      />
      <span className="text-[10px] text-muted">({compact(count)} dated)</span>
    </span>
  );
}

function ConfidenceFloor({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={selectClass}>
      <option value="">any confidence</option>
      {CONFIDENCE_FLOORS.map((c) => (
        <option key={c} value={c}>
          ≥ {Math.round(Number(c) * 100)}%
        </option>
      ))}
    </select>
  );
}

/**
 * The archive's date filters, each labelled by where its dates come from and
 * shown only when the archive has any (#297): a caption-mentioned year, CLIP's
 * era and kind estimates, the Flickr upload year and the museum catalogue date.
 */
export function ArchiveDateFilters({
  facets,
  form,
  apply,
}: {
  facets: ArchiveFacets | null;
  form: DateForm;
  /** Merge a change into the form; `immediate` false waits for a blur or submit before searching. */
  apply: (next: Partial<DateForm>, immediate?: boolean) => void;
}) {
  if (!facets) return null;
  const shown = dateFiltersShown(facets);
  if (!shown.caption && !shown.clip && !shown.upload && !shown.museum) return null;
  const commit = () => apply({});

  return (
    <>
      {shown.caption && (
        <YearRange
          label={dateLabel(facets, "year")}
          info={`Only ${(facets.dated ?? 0).toLocaleString()} captions mention a year; a range matches only those. The year is what the caption says, which may be the subject's date rather than the picture's.`}
          min={form.yearMin}
          max={form.yearMax}
          range={facets.year_range}
          count={facets.dated ?? 0}
          onType={({ min, max }) => apply(min !== undefined ? { yearMin: min } : { yearMax: max }, false)}
          onCommit={commit}
        />
      )}
      {shown.clip && (
        <span className="flex flex-wrap items-center gap-1 text-xs text-muted">
          {dateLabel(facets, "clip_era")}
          <Info
            text={`CLIP's zero-shot guess at the era and kind of picture, for ${(facets.clip_scored ?? 0).toLocaleString()} scored items; unscored items are left out when set. An estimate, not a date: "1980–1999" means the picture looks older, and below 70% confidence it was mostly digital in quarry's check.`}
          />
          <select value={form.clipKind} onChange={(e) => apply({ clipKind: e.target.value })} aria-label="CLIP kind" className={selectClass}>
            <option value="">any kind</option>
            {(facets.clip_kinds ?? []).map((k) => (
              <option key={k.name} value={k.name}>
                {CLIP_KIND_LABELS[k.name] ?? k.name} ({compact(k.count)})
              </option>
            ))}
          </select>
          {form.clipKind && (
            <ConfidenceFloor label="CLIP kind confidence" value={form.clipKindMinConf} onChange={(v) => apply({ clipKindMinConf: v })} />
          )}
          <select value={form.clipEra} onChange={(e) => apply({ clipEra: e.target.value })} aria-label="CLIP era" className={selectClass}>
            <option value="">any era</option>
            {(facets.clip_eras ?? []).map((era) => (
              <option key={era.name} value={era.name}>
                {CLIP_ERA_LABELS[era.name] ?? era.name} ({compact(era.count)})
              </option>
            ))}
          </select>
          {form.clipEra && (
            <ConfidenceFloor label="CLIP era confidence" value={form.clipEraMinConf} onChange={(v) => apply({ clipEraMinConf: v })} />
          )}
          <button
            type="button"
            aria-pressed={isDigitalPreset(form)}
            onClick={() =>
              apply(isDigitalPreset(form) ? { clipKind: "", clipEra: "", clipEraMinConf: "" } : DIGITAL_PHOTO_PRESET)
            }
            title="Photographs CLIP places in 2000 on at 70% or more: in quarry's check, 55 of 55 were digital by their EXIF, and at least 92% in the worst case."
            className={`cursor-pointer rounded-lg border px-2.5 py-2 text-xs ${
              isDigitalPreset(form)
                ? "border-accent-amber bg-accent-amber/15 text-accent-amber-ink"
                : "border-border text-muted hover:border-accent-amber/50 hover:text-foreground"
            }`}
          >
            digital-era photos
          </button>
          <a href={ERA_CALIBRATION_URL} target="_blank" rel="noopener noreferrer" className="text-[10px] text-accent-amber-ink hover:underline">
            how reliable? ↗
          </a>
        </span>
      )}
      {shown.upload && (
        <YearRange
          label={dateLabel(facets, "upload_year")}
          info={`When the photo was uploaded to Flickr, approximated from its Flickr id: never when it was taken. ${(facets.upload_dated ?? 0).toLocaleString()} items have one.`}
          min={form.uploadMin}
          max={form.uploadMax}
          range={facets.upload_year_range}
          count={facets.upload_dated ?? 0}
          onType={({ min, max }) => apply(min !== undefined ? { uploadMin: min } : { uploadMax: max }, false)}
          onCommit={commit}
        />
      )}
      {shown.museum && (
        <YearRange
          label={dateLabel(facets, "museum_year")}
          info={`The museum's catalogue date for the object, for the ${(facets.museum_matched ?? 0).toLocaleString()} items matched to a museum record; ${(facets.museum_dated ?? 0).toLocaleString()} carry a date. A range matches objects dated wholly inside it. Negative years are BCE.`}
          min={form.museumMin}
          max={form.museumMax}
          range={facets.museum_year_range}
          count={facets.museum_dated ?? 0}
          onType={({ min, max }) => apply(min !== undefined ? { museumMin: min } : { museumMax: max }, false)}
          onCommit={commit}
        />
      )}
    </>
  );
}
