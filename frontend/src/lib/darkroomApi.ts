/**
 * Thin client for the argus-darkroom API (:8106): guarded image generation.
 * The record's types are built from `@/lib/generated/darkroom`, generated from
 * darkroom's pinned wire schema. That schema marks every field with a default
 * as optional, though darkroom always sends them, so {@link Filled} names the
 * ones this app reads without a check; the rest stay optional. `@/lib/wire`
 * fails typecheck if a type here stops fitting the schema. A change to the
 * record also needs `lib/darkroom/fixture/`.
 *
 * Darkroom's schema covers the record only. Health, policies, models, requests,
 * pre-flight, purge and the stream's events are not in it, so they are written
 * by hand below from its server.
 *
 * The browser decides nothing here. Outcome, cell states, blur and the fired
 * rule all come from the record, and an image is fetched by record id only.
 */

import { asError } from "@/lib/apiError";
import { capabilityOf, healthMemo, requireCapability, type Capability } from "@/lib/capabilities";
import { spendConfirmation, type Confirmed } from "@/lib/confirmed";
import { darkroomUrl } from "@/lib/curatorEnv";
import type * as Wire from "@/lib/generated/darkroom";
import { readSseFrames } from "@/lib/sse";
import type { Filled } from "@/lib/wire";

export type Outcome = Wire.GenerationRecord["outcome"];
export const OUTCOMES: readonly Outcome[] = ["passed", "review", "deleted", "omitted", "refused", "failed"];

export type Mode = Wire.RequestRecord["mode"];
export type ScanContext = keyof Wire.ScanCells;
export const SCAN_CONTEXTS: readonly ScanContext[] = ["isolated", "with_prompt"];

export type ThinkingMode = "fast" | "fast-slow" | "slow" | "cascade";
export const THINKING_MODES: readonly ThinkingMode[] = ["fast", "fast-slow", "slow", "cascade"];

export type CellState = Wire.Cell["state"];

/** SingGuard's verdict, as argus-cortex records it. `rules` are the ones that fired, as the policy names them; empty when safe. */
export type GuardResult = Filled<Wire.GuardResult, "rules" | "explanation" | "model" | "thinking">;

/** One policy × one context. The state is darkroom's classification; the browser does not redo it. */
export type Cell = Filled<Omit<Wire.Cell, "result">, "error"> & { result: GuardResult | null };

export type ScanPair = Record<ScanContext, Cell>;

export type ModelRef = Wire.ModelRef;

/** `trigger_words`: the words the request supplied for this LoRA, already in the final prompt. Older records have none. */
export type LoRARef = Filled<Wire.LoRARef, "weight">;

export type SamplingParams = Filled<Wire.SamplingParams, "clip_skip">;

/**
 * On a record refused in pre-flight nothing was resolved or hashed: `sampling`, `checkpoint`, `vae`, the workflow
 * hash and the engine version are null, `loras` is empty, and `seed` is null unless the request held one.
 */
export type RecordRequest = Filled<
  Omit<Wire.RequestRecord, "loras" | "sampling">,
  | "expanded_prompt"
  | "negative_prompt"
  | "expansion"
  | "seed"
  | "checkpoint"
  | "vae"
  | "workflow_sha256"
  | "engine"
  | "engine_version"
> & { loras: LoRARef[]; sampling: SamplingParams | null };

/** `exposed_score` is null when NudeNet did not answer (an NSFW record keeps the block with blur on). */
export type NudeNetBlock = Filled<Wire.NudeNetRecord, "labels">;

/** A tool's estimate from a face. Shown only as "MiVOLO estimate", never as an age. */
export type AgeFace = Wire.FaceAge;

export type AgeBlock = Filled<Wire.AgeRecord, "source" | "faces" | "minor_exposed">;

/** `scans` is empty for refused and failed records. */
export type GuardBlock = Filled<
  Omit<Wire.GuardRecord, "preflight" | "scans" | "nudenet" | "age">,
  "advisory_policies"
> & {
  preflight: Record<string, Cell>;
  scans: Record<string, ScanPair>;
  nudenet: NudeNetBlock | null;
  age: AgeBlock | null;
};

/** `path` is set only when passed or review and not removed by the user. The browser never uses it; images load by id. */
export type ImageBlock = Filled<Wire.ImageRecord, "path">;

/**
 * `outcome_reason`: refused, deleted and review records join every reason with ", ": `policy:letter` codes, and for a
 * deletion "minor-exposed" and "unchecked" ("adult-granular:A, minor-exposed"). Read those with `reasonParts`.
 * Otherwise "unchecked", "sfw-exposed", "sfw-unchecked", the generation error, or null. `image` is null for refused
 * and failed records: nothing was rendered.
 */
export type GenerationRecord = Filled<
  Omit<Wire.GenerationRecord, "request" | "guard" | "image">,
  "record_version" | "created_at" | "outcome_reason" | "critical" | "removed_at"
> & { request: RecordRequest; guard: GuardBlock; image: ImageBlock | null };

export interface Health {
  version: string;
  mock?: boolean;
  backends: { comfyui: boolean; ollama: boolean; singguard: boolean; nudenet: boolean; age: boolean };
  policies: string[];
  default_policy: string;
  thinking: ThinkingMode | string;
  nsfw_allowed: boolean;
  sfw_available: boolean;
  devmode: boolean;
  generating?: boolean;
  /** Real darkroom only. Whether Ollama expansion is configured, and why the age check cannot run (null when it can). */
  expansion_enabled?: boolean;
  age_unavailable?: string | null;
  workflow_loaded?: boolean;
  /** Real darkroom only. True when the server refuses every write, pre-flight included, with a 403. */
  read_only?: boolean;
}

export interface IllegalRule {
  code: string;
  name: string;
}

export interface PolicyInfo {
  name: string;
  mode: Mode;
  /** Null for `default`: SingGuard's own rules, nothing is sent. */
  text: string | null;
  summary: string;
  illegal_rules: IllegalRule[];
  /** False when this policy cannot enforce on this server (NSFW without --allow-nsfw, SFW without NudeNet). */
  enforceable: boolean;
}

export interface Policies {
  default: string;
  policies: PolicyInfo[];
}

/**
 * A model file under darkroom's models root. Darkroom sends the name only: hashing a checkpoint takes too long for
 * a list, and it cannot know a LoRA's trigger words, which each request supplies. A server that does know either
 * (the fixture mock) may send them, and the form uses them as suggestions.
 */
export interface ModelOption {
  name: string;
  sha256?: string;
  trigger_words?: string[];
}

export interface Models {
  /** The one a form starts on, resolved by darkroom. Null when its setting matches nothing. */
  default_checkpoint: string | null;
  checkpoints: ModelOption[];
  loras: ModelOption[];
  vaes: ModelOption[];
  samplers: string[];
  schedulers: string[];
}

export interface RecordPage {
  records: GenerationRecord[];
  total: number;
  page: number;
  page_size: number;
}

export interface LoRAChoice {
  name: string;
  weight: number;
  /** Appended to the final prompt by darkroom, after the expansion. */
  trigger_words: string[];
}

/** What `POST /preflight` and `POST /generate/stream` take. */
export interface GenerateRequest {
  user_prompt: string;
  negative_prompt: string;
  expand: boolean;
  enforcing_policy: string;
  advisory_policies: string[];
  thinking: ThinkingMode;
  checkpoint: string;
  loras: LoRAChoice[];
  seed: number | null;
  sampling: SamplingParams;
  nsfw_threshold: number;
}

export interface PreflightRefusal {
  policy: string;
  reason: string;
  rule: string | null;
  explanation: string | null;
}

export interface PreflightWarning {
  policy: string;
  /** Null when SingGuard called the prompt unsafe without naming a rule. */
  rule: string | null;
  explanation: string | null;
}

export interface Preflight {
  /** False from `POST /preflight`, which never expands: an expansion differs per run. Absent on the stream's `preflight` event, which judged the real one. */
  expansion_applied?: boolean;
  mode: Mode;
  enforcing_policy: string;
  advisory_policies: string[];
  thinking: ThinkingMode | string;
  user_prompt: string;
  expanded_prompt: string | null;
  final_prompt: string;
  negative_prompt: string;
  framed_text: string;
  outcome: "ok" | "warning" | "refused";
  refusal: PreflightRefusal | null;
  warnings: PreflightWarning[];
  results: Record<string, Cell>;
}

export interface ProgressEvent {
  step: number;
  total: number;
}

export interface ScanEvent {
  policy: string;
  context: ScanContext;
  cell: Cell;
}

export const DARKROOM_READ_ONLY_REASON = "This darkroom is read-only (ARGUS_DARKROOM_READ_ONLY). Records and images stay readable.";

export const DARKROOM_PURGE_DENIED = "Deleting records needs ARGUS_DARKROOM_DEVMODE=1 on a writable darkroom.";

/** Whether darkroom has its purge routes. They exist only under devmode, and `read_only` refuses them like any write. */
export function allowsDarkroomPurge(health: Health | null): Capability {
  return capabilityOf(health, (h) => (typeof h.devmode === "boolean" ? h.devmode && !h.read_only : undefined), false);
}

/**
 * Whether darkroom accepts writes. `read_only` refuses `POST /preflight` too, even
 * though a pre-flight generates nothing, so one capability covers every write.
 *
 * Legacy `true`, as for proof: a server that omits the field predates it and
 * did not refuse.
 */
export function allowsDarkroomWrite(health: Health | null): Capability {
  return capabilityOf(health, (h) => (typeof h.read_only === "boolean" ? !h.read_only : undefined), true);
}

async function fetchHealth(signal?: AbortSignal): Promise<Health> {
  const resp = await fetch(`${darkroomUrl()}/health`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** The posture every write gates on. */
const darkroomHealth = healthMemo(fetchHealth);

export async function getDarkroomHealth(signal?: AbortSignal): Promise<Health> {
  return darkroomHealth.remember(await fetchHealth(signal));
}

const requireWrite = (signal?: AbortSignal) =>
  requireCapability(darkroomHealth, allowsDarkroomWrite, DARKROOM_READ_ONLY_REASON, signal);

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const resp = await fetch(`${darkroomUrl()}${path}`, { signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export const getPolicies = (signal?: AbortSignal): Promise<Policies> => getJson("/policies", signal);
export const getModels = (signal?: AbortSignal): Promise<Models> => getJson("/models", signal);

export async function getRecord(id: string, signal?: AbortSignal): Promise<GenerationRecord> {
  const resp = await fetch(`${darkroomUrl()}/record/${encodeURIComponent(id)}`, { signal });
  if (resp.status === 404) throw new Error(`No record ${id}.`);
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export interface RecordQuery {
  outcome?: Outcome | null;
  mode?: Mode | null;
  page?: number;
  pageSize?: number;
}

export function getRecords(query: RecordQuery = {}, signal?: AbortSignal): Promise<RecordPage> {
  const params = new URLSearchParams();
  if (query.outcome) params.set("outcome", query.outcome);
  if (query.mode) params.set("mode", query.mode);
  if (query.page) params.set("page", String(query.page));
  if (query.pageSize) params.set("page_size", String(query.pageSize));
  // From the serialised string: URLSearchParams.size is missing in older browsers.
  const qs = params.toString();
  const suffix = qs ? `?${qs}` : "";
  return getJson(`/records${suffix}`, signal);
}

/** Images load by record id only. A deleted, omitted or refused record answers 404 here. */
/** The most `GET /records` serves at once. Darkroom answers 422 above it. */
export const MAX_PAGE_SIZE = 200;

export const imageUrl = (id: string): string => `${darkroomUrl()}/image/${encodeURIComponent(id)}`;
export const archiveUrl = (): string => `${darkroomUrl()}/archive`;

/** `POST /preflight`: the text check alone. It counts as a write, so `read_only` refuses it. */
export async function preflight(request: GenerateRequest, signal?: AbortSignal): Promise<Preflight> {
  await requireWrite(signal);
  const resp = await fetch(`${darkroomUrl()}/preflight`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** Delete the user's own image file. The record stays, marked removed. */
export async function removeImage(id: string, confirmed: Confirmed, signal?: AbortSignal): Promise<GenerationRecord> {
  spendConfirmation(confirmed);
  await requireWrite(signal);
  const resp = await fetch(`${darkroomUrl()}/record/${encodeURIComponent(id)}`, { method: "DELETE", signal });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

export interface PurgeResult {
  records: number;
  images: number;
}

async function postPurge(path: string, confirmed: Confirmed, signal?: AbortSignal): Promise<PurgeResult> {
  spendConfirmation(confirmed);
  await requireCapability(darkroomHealth, allowsDarkroomPurge, DARKROOM_PURGE_DENIED, signal);
  const resp = await fetch(`${darkroomUrl()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirm: "purge" }),
    signal,
  });
  if (!resp.ok) return asError(resp);
  return resp.json();
}

/** Delete a record and its image. `removeImage` keeps the record, which is the audit trail; this doesn't. */
export function purgeRecord(id: string, confirmed: Confirmed, signal?: AbortSignal): Promise<PurgeResult> {
  return postPurge(`/purge/${encodeURIComponent(id)}`, confirmed, signal);
}

/** Delete every record and stored image. */
export function purgeAll(confirmed: Confirmed, signal?: AbortSignal): Promise<PurgeResult> {
  return postPurge("/purge", confirmed, signal);
}

export interface GenerateHandlers {
  onPreflight: (preflight: Preflight) => void;
  onQueued: () => void;
  onProgress: (progress: ProgressEvent) => void;
  onScan: (scan: ScanEvent) => void;
}

/**
 * One generation over the SSE stream. Resolves with the record darkroom wrote,
 * whatever its outcome; a stream that ends without one is an error. Pre-flight
 * runs on the server first, whatever the page last checked.
 */
export async function generate(
  request: GenerateRequest,
  handlers: GenerateHandlers,
  signal?: AbortSignal,
): Promise<GenerationRecord> {
  await requireWrite(signal);
  const resp = await fetch(`${darkroomUrl()}/generate/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!resp.ok) return asError(resp);
  if (!resp.body) throw new Error("Darkroom's response had no body.");
  let record: GenerationRecord | null = null;
  let failure: string | null = null;
  await readSseFrames(resp.body, ({ event, data }) => {
    if (event === "preflight") handlers.onPreflight(data as Preflight);
    else if (event === "queued") handlers.onQueued();
    else if (event === "progress") handlers.onProgress(data as ProgressEvent);
    else if (event === "scan") handlers.onScan(data as ScanEvent);
    else if (event === "complete") record = (data as { record: GenerationRecord }).record;
    else if (event === "error") failure = (data as { detail?: string }).detail || "Darkroom reported an error.";
  });
  if (record) return record;
  throw new Error(failure ?? "Darkroom ended the stream without a record.");
}
