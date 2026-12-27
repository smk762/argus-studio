/** Thin client for the argus-quarry provenance API (:8102): the pool, plus the public-domain archives. */

import { asError } from "@/lib/apiError";
import { capabilityOf, healthMemo, requireCapability, type Capability } from "@/lib/capabilities";
import { readNdjson } from "@/lib/lensApi";

import { quarryUrl } from "@/lib/curatorEnv";
import { forgetQuarryToken, quarryAuthHeaders, QuarryTokenRequired, readQuarryToken } from "@/lib/quarryToken";

export interface QuarryHealth {
  status: string;
  service: string;
  version: string;
  quarry_home: string;
  /** ARGUS_QUARRY_ALLOW_FETCH=1 (newer quarry); absent on older servers. */
  fetch_allowed?: boolean;
  /** A write needs ARGUS_QUARRY_API_TOKEN now (cortex ADR-0012, argus-quarry#122); absent on older servers. */
  api_token_required?: boolean;
}

async function fetchQuarryHealth(signal?: AbortSignal): Promise<QuarryHealth> {
  const resp = await fetch(`${quarryUrl()}/health`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** The posture {@link fetchSlice} gates on. */
const quarryHealth = healthMemo(fetchQuarryHealth);

export async function getQuarryHealth(signal?: AbortSignal): Promise<QuarryHealth> {
  return quarryHealth.remember(await fetchQuarryHealth(signal));
}

/**
 * Whether this server lands archive slices itself (`ARGUS_QUARRY_ALLOW_FETCH=1`).
 * Legacy `false`: a quarry that omits the field predates the fetch route.
 */
export function allowsFetch(health: QuarryHealth | null): Capability {
  return capabilityOf(health, (h) => h.fetch_allowed, false);
}

/**
 * Whether quarry can serve its pool, separate from whether it's up. `/health` is
 * liveness and answers 200 on an empty pool. `/ready` answers 503 until the
 * provenance database opens.
 *
 * - `not_ready`: quarry's own 503. It has one reason for a pool that doesn't
 *   exist yet and for one that's unmigrated or unreadable, so this can't tell
 *   an empty pool from a broken one. An initialised pool with no photos is `ready`.
 * - `unknown`: any other answer, such as a quarry older than `/ready` (404) or a
 *   proxy's own 503. Callers carry on as if `/ready` didn't exist.
 */
export type QuarryReadiness = "ready" | "not_ready" | "unknown";

export async function getQuarryReadiness(signal?: AbortSignal): Promise<QuarryReadiness> {
  const resp = await fetch(`${quarryUrl()}/ready`, { signal });
  if (resp.ok) return "ready";
  if (resp.status !== 503) return "unknown";
  const body = (await resp.json().catch(() => null)) as { status?: unknown } | null;
  return body?.status === "unavailable" ? "not_ready" : "unknown";
}

export interface QuarryStats {
  subjects: number;
  photographs: number;
  total_bytes: number;
  by_status: Record<string, number>;
  by_category: Record<string, number>;
  by_source: Record<string, number>;
  by_licence: Record<string, number>;
}

export async function getQuarryStats(signal?: AbortSignal): Promise<QuarryStats> {
  const resp = await fetch(`${quarryUrl()}/stats`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export interface QuarrySubject {
  folder: string;
  category: string;
  photo_count: number;
}

export async function listQuarrySubjects(category?: string, signal?: AbortSignal): Promise<QuarrySubject[]> {
  const params = new URLSearchParams(category ? { category } : {});
  const resp = await fetch(`${quarryUrl()}/subjects?${params.toString()}`, { signal });
  if (!resp.ok) return asError(resp);
  const data: { subjects: QuarrySubject[] } = await resp.json();
  return data.subjects;
}

export interface QuarryPhoto {
  id: number;
  subject: string;
  category: string;
  title: string | null;
  photographer: string | null;
  year: number | null;
  source: string;
  source_url: string;
  licence: string;
  attribution: string | null;
  width: number | null;
  height: number | null;
  file_size: number | null;
  filename: string | null;
  sha256: string | null;
  remote_url: string;
  status: string;
  downloaded_at: string | null;
}

export interface QuarryPhotoFilters {
  category?: string;
  subject?: string;
  licence?: string;
  source?: string;
  limit?: number;
  offset?: number;
}

export interface QuarryPhotoPage {
  total: number;
  offset: number;
  limit: number;
  photos: QuarryPhoto[];
}

export async function listQuarryPhotos(filters: QuarryPhotoFilters, signal?: AbortSignal): Promise<QuarryPhotoPage> {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.subject) params.set("subject", filters.subject);
  if (filters.licence) params.set("licence", filters.licence);
  if (filters.source) params.set("source", filters.source);
  params.set("limit", String(filters.limit ?? 60));
  params.set("offset", String(filters.offset ?? 0));
  const resp = await fetch(`${quarryUrl()}/photos?${params.toString()}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** One photograph by id, whatever its status. `GET /photos` lists only `complete` ones. */
export async function getQuarryPhoto(id: number, signal?: AbortSignal): Promise<QuarryPhoto> {
  const resp = await fetch(`${quarryUrl()}/photos/${id}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** A `?photo=` value as a photo id, or null if it isn't one. */
export function parsePhotoId(raw: string | null): number | null {
  if (!raw || !/^[1-9][0-9]*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

/**
 * A provenance link that's safe to put in an `href`, or null. These URLs come
 * from third-party metadata, and React renders a `javascript:` href as given.
 */
export function externalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const { protocol } = new URL(raw);
    return protocol === "http:" || protocol === "https:" ? raw : null;
  } catch {
    return null;
  }
}

/** Build a /thumb URL for a pooled photograph. */
export function quarryThumbUrl(id: number, size = 384): string {
  return `${quarryUrl()}/thumb?id=${id}&size=${size}`;
}

// --- public-domain metadata archives (PD12M, Megalith-10m) -----------------
// Search runs over quarry's local DuckDB index of each archive; a *slice* is a
// saved query landed into the pool through quarry's ingest pipeline. Shapes
// mirror argus_quarry.archives (ArchiveQuery / SliceSpec).

export interface ArchiveStatus {
  name: string;
  title: string;
  description: string;
  /** QUARRY_<NAME>_DIR is set. */
  configured: boolean;
  /** That directory exists on the quarry host. */
  present: boolean;
  /** `argus-quarry archives index <name>` has been run. */
  indexed: boolean;
  items: number | null;
}

export interface ArchiveListing {
  /** ARGUS_QUARRY_ALLOW_FETCH=1: the server will land slices itself. */
  fetch_allowed: boolean;
  archives: ArchiveStatus[];
}

export async function listArchives(signal?: AbortSignal): Promise<ArchiveListing> {
  const resp = await fetch(`${quarryUrl()}/archives`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export interface FacetCount {
  name: string;
  count: number;
}

export interface ArchiveFacets {
  total: number;
  sized: number;
  n_collections: number;
  collections: FacetCount[];
  licences: FacetCount[];
  mimes: FacetCount[];
  /** Caption-derived tone counts (bw / color); absent on older quarry. */
  tones?: FacetCount[];
  /** Caption-derived medium counts (photo, painting, drawing, print, map, text, object). */
  mediums?: FacetCount[];
  /** Items whose caption mentions a year, and the range of those years. */
  dated?: number;
  year_range?: [number, number] | null;
  /** Where each date-like field comes from (`caption`, `clip-zero-shot`, `flickr-upload`, `museum-catalogue`); quarry#19. */
  date_sources?: Partial<Record<"year" | "clip_era" | "clip_kind" | "upload_year" | "museum_year", string>>;
  /** Items with a CLIP era estimate, and the counts per era and per kind (PD12M). */
  clip_scored?: number;
  clip_eras?: FacetCount[];
  clip_kinds?: FacetCount[];
  /** Items with an upload year, and their range (Megalith). */
  upload_dated?: number;
  upload_year_range?: [number, number] | null;
  /** Items matched to a museum record, those with its catalogue date, and the range (PD12M). */
  museum_matched?: number;
  museum_dated?: number;
  museum_year_range?: [number, number] | null;
}

export async function getArchiveFacets(name: string, signal?: AbortSignal): Promise<ArchiveFacets> {
  const resp = await fetch(`${quarryUrl()}/archives/${encodeURIComponent(name)}/facets`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export interface ArchiveQuery {
  /** Caption terms that must all appear; "quoted phrases" stay whole, a leading - excludes. */
  q?: string;
  /** Caption terms none of which may appear (same syntax). */
  exclude?: string;
  collections?: string[];
  licences?: string[];
  mimes?: string[];
  min_width?: number;
  min_height?: number;
  min_short_side?: number;
  orientation?: "landscape" | "portrait" | "square";
  sized_only?: boolean;
  /** Caption-derived; items whose caption doesn't say are excluded. */
  tone?: "bw" | "color";
  mediums?: string[];
  /** A caption-mentioned year in range; undated items never match. */
  year_min?: number;
  year_max?: number;
  /** CLIP zero-shot estimates; unscored items never match. */
  clip_eras?: string[];
  clip_era_min_conf?: number;
  clip_kinds?: string[];
  clip_kind_min_conf?: number;
  /** When the photo was uploaded (Megalith), never when it was taken. */
  upload_year_min?: number;
  upload_year_max?: number;
  /** The museum's catalogue date: begins at or after `min`, ends at or before `max` (BCE < 0). */
  museum_year_min?: number;
  museum_year_max?: number;
  ids?: string[];
  sort?: "shuffle" | "largest";
}

export interface ArchiveItem {
  id: string;
  url: string;
  /** A small rendition the browser can load directly (Flickr's 500px), or null. */
  thumb_url: string | null;
  source_url: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  licence: string;
  /** PD12M institution or Flickr owner account. */
  collection: string | null;
  mime: string | null;
  /** Caption-derived cues (null when the caption doesn't say). */
  tone?: "bw" | "color" | null;
  medium?: string | null;
  year?: number | null;
  /** CLIP zero-shot estimates and their probabilities. */
  clip_era?: string | null;
  clip_era_conf?: number | null;
  clip_kind?: string | null;
  clip_kind_conf?: number | null;
  /** The year it was uploaded to Flickr, approximate; never when it was taken. */
  upload_year?: number | null;
  /** The matched museum record (`met`), its catalogue date as written and as years. */
  museum?: string | null;
  museum_object_url?: string | null;
  museum_date?: string | null;
  museum_year_begin?: number | null;
  museum_year_end?: number | null;
}

export interface ArchivePage {
  total: number;
  offset: number;
  limit: number;
  items: ArchiveItem[];
}

/** The query as the server's GET parameters (lists comma-joined). */
export function archiveParams(query: ArchiveQuery): URLSearchParams {
  const p = new URLSearchParams();
  if (query.q?.trim()) p.set("q", query.q.trim());
  if (query.exclude?.trim()) p.set("exclude", query.exclude.trim());
  if (query.collections?.length) p.set("collection", query.collections.join(","));
  if (query.licences?.length) p.set("licence", query.licences.join(","));
  if (query.mimes?.length) p.set("mime", query.mimes.join(","));
  if (query.min_width) p.set("min_width", String(query.min_width));
  if (query.min_height) p.set("min_height", String(query.min_height));
  if (query.min_short_side) p.set("min_short_side", String(query.min_short_side));
  if (query.orientation) p.set("orientation", query.orientation);
  if (query.sized_only) p.set("sized_only", "true");
  if (query.tone) p.set("tone", query.tone);
  if (query.mediums?.length) p.set("medium", query.mediums.join(","));
  if (query.year_min != null) p.set("year_min", String(query.year_min));
  if (query.year_max != null) p.set("year_max", String(query.year_max));
  if (query.clip_eras?.length) p.set("clip_era", query.clip_eras.join(","));
  if (query.clip_era_min_conf != null) p.set("clip_era_min_conf", String(query.clip_era_min_conf));
  if (query.clip_kinds?.length) p.set("clip_kind", query.clip_kinds.join(","));
  if (query.clip_kind_min_conf != null) p.set("clip_kind_min_conf", String(query.clip_kind_min_conf));
  if (query.upload_year_min != null) p.set("upload_year_min", String(query.upload_year_min));
  if (query.upload_year_max != null) p.set("upload_year_max", String(query.upload_year_max));
  if (query.museum_year_min != null) p.set("museum_year_min", String(query.museum_year_min));
  if (query.museum_year_max != null) p.set("museum_year_max", String(query.museum_year_max));
  if (query.ids?.length) p.set("ids", query.ids.join(","));
  if (query.sort) p.set("sort", query.sort);
  return p;
}

export async function searchArchive(
  name: string,
  query: ArchiveQuery,
  page: { limit: number; offset: number },
  signal?: AbortSignal,
): Promise<ArchivePage> {
  const p = archiveParams(query);
  p.set("limit", String(page.limit));
  p.set("offset", String(page.offset));
  const resp = await fetch(`${quarryUrl()}/archives/${encodeURIComponent(name)}/search?${p.toString()}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** One archive item by id. */
export async function getArchiveItem(name: string, id: string, signal?: AbortSignal): Promise<ArchiveItem> {
  const resp = await fetch(`${quarryUrl()}/archives/${encodeURIComponent(name)}/items/${encodeURIComponent(id)}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** Thumbnail via quarry: rendered in memory for PD12M, a redirect to Flickr's own small size for Megalith. */
export function archiveThumbUrl(name: string, id: string, size = 384): string {
  return `${quarryUrl()}/archives/${encodeURIComponent(name)}/thumb?id=${encodeURIComponent(id)}&size=${size}`;
}

/** A saved query plus where it lands — what `argus-quarry archives fetch slice.json` runs. */
export interface SliceSpec {
  archive: string;
  query: ArchiveQuery;
  category: string;
  subject: string;
  limit: number;
}

export interface SlicePlan {
  slice: SliceSpec;
  matches: number;
  will_fetch: number;
  command: string;
  fetch_allowed: boolean;
}

export async function planSlice(
  name: string,
  query: ArchiveQuery,
  target: { category: string; subject: string; limit: number },
  signal?: AbortSignal,
): Promise<SlicePlan> {
  const p = archiveParams(query);
  p.set("category", target.category);
  p.set("subject", target.subject);
  p.set("limit", String(target.limit));
  const resp = await fetch(`${quarryUrl()}/archives/${encodeURIComponent(name)}/slice?${p.toString()}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** One NDJSON frame from POST /archives/{name}/fetch. */
export interface SliceFetchFrame {
  type: "start" | "item" | "done" | "error";
  total?: number;
  done?: number;
  status?: "complete" | "skipped" | "duplicate" | "quarantined" | "oversize" | "failed";
  url?: string;
  reason?: string | null;
  message?: string;
  summary?: Record<string, number | boolean>;
}

/**
 * Land a slice in the pool, streaming progress. Rejects on a streamed `error`
 * frame, and with {@link CapabilityRefused} before any request when the host
 * has fetch disabled (the page offers slice.json + the CLI command instead).
 * Sends the tab's stored service token ({@link readQuarryToken}). Rejects with
 * {@link QuarryTokenRequired} before any request when `/health` says a write
 * needs the token and none is kept, and on a 401, so the page can ask for it
 * and retry.
 */
export async function fetchSlice(
  spec: SliceSpec,
  onFrame: (frame: SliceFetchFrame) => void,
  signal?: AbortSignal,
): Promise<Record<string, number | boolean>> {
  await requireCapability(
    quarryHealth,
    allowsFetch,
    "This argus-quarry server doesn't land slices itself (ARGUS_QUARRY_ALLOW_FETCH is off); download slice.json and run the CLI command instead.",
    signal,
  );
  const token = readQuarryToken();
  // Ask before a request quarry would refuse (the health is the one requireCapability just read).
  if (!token && (await quarryHealth.current(signal))?.api_token_required === true) throw new QuarryTokenRequired(false);
  const resp = await fetch(`${quarryUrl()}/archives/${encodeURIComponent(spec.archive)}/fetch`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...quarryAuthHeaders(token) },
    body: JSON.stringify(spec),
    signal,
  });
  if (resp.status === 401) {
    // A refused token is wrong for this server: drop it so the next try asks afresh.
    if (token) forgetQuarryToken();
    throw new QuarryTokenRequired(token !== null);
  }
  if (!resp.ok) return asError(resp);
  let summary: Record<string, number | boolean> | null = null;
  let streamedError: string | null = null;
  await readNdjson(resp, (obj) => {
    const frame = obj as unknown as SliceFetchFrame;
    onFrame(frame);
    if (frame.type === "done") summary = frame.summary ?? {};
    else if (frame.type === "error") streamedError = frame.message ?? "fetch failed";
  });
  if (streamedError) throw new Error(streamedError);
  if (!summary) throw new Error("Fetch stream ended without a result");
  return summary;
}

/** Most rows one match-set slice asks for. */
export const SLICE_MAX = 5000;

/**
 * The "Max images" field as the slice limit quarry gets: a whole number, capped at {@link SLICE_MAX}, or null when
 * the field is empty, not a positive whole number ("150.5", "abc", "0"), so the form treats it as invalid rather
 * than sending a fraction as a LIMIT.
 */
export function sliceLimit(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return n >= 1 ? Math.min(n, SLICE_MAX) : null;
}
