"use client";

import { useState } from "react";
import { createControls, RESAMPLING_METHODS, type AtlasInputs, type Resampling } from "@/lib/atlasApi";
import { bboxText, controlLayers, isVrt } from "@/lib/atlasView";
import { capabilityReason, permits, type Capability } from "@/lib/capabilities";
import { CapabilityNotice } from "@/components/CapabilityNotice";
import { Field, inputClass } from "@/components/atlas/fields";
import { OsmFetch } from "@/components/atlas/OsmFetch";
import { Tooltip } from "@/components/Tooltip";

/**
 * Plan a canvas and write its GDAL controls (`POST /controls`). CPU only, so
 * atlas serves it even on a host where baking is off: a visitor can always see
 * how the AOI lands on the Web Mercator grid before anyone spends a GPU bake.
 *
 * Inputs are *names under the server's ARGUS_ATLAS_DEM_DIR*, picked from
 * `GET /inputs`; studio never sends a filesystem path.
 */
export function NewCanvas({
  inputs,
  canGdal,
  canOsm,
  onCreated,
  onInputsChanged,
}: {
  inputs: AtlasInputs | null;
  canGdal: Capability;
  canOsm: Capability;
  onCreated: (jobId: string) => void;
  onInputsChanged: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [dem, setDem] = useState("");
  const [bbox, setBbox] = useState("");
  // The bbox the last picked extract filled in, "" when it filled none.
  const [filledBbox, setFilledBbox] = useState("");
  const [extract, setExtract] = useState("");
  const [sizing, setSizing] = useState<"long_side" | "resolution">("long_side");
  const [longSide, setLongSide] = useState("1024");
  const [resolution, setResolution] = useState("");
  const [seaLevel, setSeaLevel] = useState("");
  const [resampling, setResampling] = useState<Resampling | "">("");
  const [jobId, setJobId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dems = inputs?.dems ?? [];
  const extracts = inputs?.osm ?? [];
  const chosen = extracts.find((e) => e.name === extract);

  const pickExtract = (name: string) => {
    setExtract(name);
    const e = extracts.find((x) => x.name === name);
    // An extract was fetched for one bbox; start from it, the operator can still narrow it. The last extract's
    // fill, left as it was, is not the operator's: B's layers must not go out with A's area.
    if (e && (!bbox.trim() || bbox === filledBbox)) {
      const filled = bboxText(e.bbox);
      setBbox(filled);
      setFilledBbox(filled);
    }
  };

  const num = (v: string) => (v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : undefined);
  // Said here, since a field left out of the request is built with atlas's default instead.
  const size = num(sizing === "long_side" ? longSide : resolution);
  const sizeName = sizing === "long_side" ? "Long side" : "Resolution";
  const numberProblem =
    size === undefined || size <= 0
      ? `${sizeName} needs a number above 0${sizing === "resolution" ? ", such as 30 or 12.5" : ""}.`
      : seaLevel.trim() !== "" && num(seaLevel) === undefined
        ? "Sea level needs a plain number, such as 0.5 or -2, or nothing."
        : null;
  const aoi = bbox.replace(/\s+/g, "");
  const ready = dem && aoi.split(",").length === 4 && numberProblem === null;
  const gdalReason = capabilityReason(canGdal, "GDAL is missing on this host, so it cannot build controls.");

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const job = await createControls({
        dem,
        bbox: aoi,
        layers: controlLayers(chosen),
        sea_level: num(seaLevel),
        resampling: resampling || undefined,
        long_side: sizing === "long_side" ? size : undefined,
        resolution: sizing === "resolution" ? size : undefined,
        job_id: jobId.trim() || undefined,
      });
      onCreated(job.job_id);
      setOpen(false);
      setJobId("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the controls");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-border bg-surface/50">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left"
      >
        <span className="text-sm font-medium text-foreground">New canvas</span>
        <span className="text-xs text-muted">{open ? "Hide" : "DEM + AOI → hillshade, slope and layer controls (no GPU)"}</span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-border px-5 py-4">
          {dems.length === 0 && (
            <p className="text-xs text-muted">
              No DEMs found under <span className="font-mono">{inputs?.root ?? "ARGUS_ATLAS_DEM_DIR"}</span>. Put a GeoTIFF
              (or a GDAL <span className="font-mono">.vrt</span> mosaic) there, e.g. Copernicus GLO-30, and reload.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="DEM">
              <select value={dem} onChange={(e) => setDem(e.target.value)} className={inputClass}>
                <option value="">— choose a DEM —</option>
                {dems.map((d) => (
                  <option key={d} value={d}>
                    {d}
                    {isVrt(d) ? " (VRT mosaic)" : ""}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="OSM layers (optional)">
              <select value={extract} onChange={(e) => pickExtract(e.target.value)} className={inputClass}>
                <option value="">none — hillshade only</option>
                {extracts.map((e) => (
                  <option key={e.name} value={e.name}>
                    {e.name} ({Object.keys(controlLayers(e) ?? {}).join(", ")})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Job id (optional)">
              <input value={jobId} onChange={(e) => setJobId(e.target.value)} placeholder="garda-1" className={inputClass} />
            </Field>
          </div>
          {isVrt(dem) && (
            <p className="text-[11px] leading-relaxed text-muted">
              A <span className="font-mono">.vrt</span> names its source tiles, so they must resolve from the atlas host.
              The job pins the hash of the <span className="font-mono">.vrt</span> file only, not of those tiles.
            </p>
          )}
          <Field label="AOI (west,south,east,north in degrees)">
            <input
              value={bbox}
              onChange={(e) => setBbox(e.target.value)}
              placeholder="10.60,45.44,10.76,45.60"
              className={`${inputClass} font-mono`}
            />
          </Field>
          <OsmFetch
            bbox={aoi}
            existing={extracts.map((e) => e.name)}
            canOsm={canOsm}
            canGdal={canGdal}
            onFetched={async (name) => {
              await onInputsChanged();
              setExtract(name);
            }}
          />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Canvas size by">
              <select
                value={sizing}
                onChange={(e) => setSizing(e.target.value as "long_side" | "resolution")}
                className={inputClass}
              >
                <option value="long_side">long side (px)</option>
                <option value="resolution">ground resolution (m/px)</option>
              </select>
            </Field>
            {sizing === "long_side" ? (
              <Field label="Long side (≤ 1536, multiple of 64)">
                <input value={longSide} onChange={(e) => setLongSide(e.target.value)} inputMode="numeric" className={inputClass} />
              </Field>
            ) : (
              <Field label="Resolution (m/px)">
                <input value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="30" inputMode="decimal" className={inputClass} />
              </Field>
            )}
            <Field label="Sea level (m, coasts)">
              <input value={seaLevel} onChange={(e) => setSeaLevel(e.target.value)} placeholder="unset" inputMode="decimal" className={inputClass} />
            </Field>
            <Field label="Resampling">
              <select
                value={resampling}
                onChange={(e) => setResampling(e.target.value as Resampling | "")}
                className={inputClass}
              >
                <option value="">auto (by upsampling ratio)</option>
                {RESAMPLING_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {canGdal === false && gdalReason && <CapabilityNotice reason={gdalReason} />}
          <div className="flex flex-wrap items-center gap-4">
            <Tooltip text={gdalReason ?? ""} describe>
            <button
              type="button"
              onClick={submit}
              disabled={!ready || busy || !permits(canGdal)}
              className="rounded-lg bg-accent-blue px-4 py-1.5 text-sm font-medium text-on-accent transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {busy ? "Running GDAL…" : "Build controls"}
            </button>
            </Tooltip>
            {numberProblem && <span className="text-xs text-accent-red-ink">{numberProblem}</span>}
            {error && <span className="text-xs text-accent-red-ink">{error}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
