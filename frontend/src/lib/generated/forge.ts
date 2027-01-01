// Generated from smk762/argus-forge@58a593c (0.6.1.dev16+g58a593c) schema/forge-wire.schema.json.
// Do not edit: change schema/pins.json and run `npm run wire:pull`.

export interface ForgeWire {
  ActiveRun?: ActiveRun;
  DatasetInfo?: DatasetInfo;
  ForgeRequest?: ForgeRequest;
  ForgeResult?: ForgeResult;
  GeneratedFile?: GeneratedFile;
  InspectRequest?: InspectRequest;
  ManifestRow?: ManifestRow;
  ParamOverrides?: ParamOverrides;
  PoseLabels?: PoseLabels;
  RunActiveError?: RunActiveError;
  RunArtifact?: RunArtifact;
  RunEvent?: RunEvent;
  RunRequest?: RunRequest;
  RunState?: RunState;
  SizeHint?: SizeHint;
  TargetProfile?: TargetProfile;
  TrainerInfo?: TrainerInfo;
  TrainingParams?: TrainingParams;
}
/**
 * The run that blocks a new one (``RunActiveError.active_run``).
 */
export interface ActiveRun {
  run_id: string;
  status: "running" | "succeeded" | "failed" | "cancelled";
}
/**
 * What forge found in an export directory.
 */
export interface DatasetInfo {
  caption_count: number;
  export_dir: string;
  image_count: number;
  manifest_present: boolean;
  manifest_rows?: number;
  manifest_version?: string | null;
  missing_from_disk?: number;
  size_hint: SizeHint;
  suggested: TrainingParams;
  target_profile?: TargetProfile;
}
/**
 * Dataset-size guidance for the target category (mirrors the curate UI).
 */
export interface SizeHint {
  text: string;
  tone: "empty" | "low" | "good" | "high";
}
/**
 * Resolved hyperparameters for one LoRA run.
 *
 * ``total_steps`` counts sample presentations (images x repeats x epochs) —
 * the number the curate UI displays; ``optimizer_steps`` divides by batch
 * size, which is what trainers actually count.
 */
export interface TrainingParams {
  batch_size: number;
  epochs: number;
  images: number;
  network_alpha: number;
  network_dim: number;
  optimizer: string;
  optimizer_steps: number;
  precision: string;
  repeats: number;
  resolution: number;
  scheduler: string;
  text_encoder_lr: number;
  total_steps: number;
  unet_lr: number;
}
/**
 * What a dataset was curated for — shared verbatim across the suite.
 *
 * Inherited unchanged from stage to stage (curator → lens → forge → proof) so
 * a decision made once at curation time is honoured everywhere downstream; no
 * stage remaps the taxonomy.
 *
 * ``modality`` defaults to ``image``, so a profile without it reads exactly as
 * before. A ``speech`` profile pairs with a :data:`SpeechCategory` (default
 * ``voice``) and an image profile with a :data:`TargetCategory`; a mismatch is
 * refused. For speech, ``target_backend`` names a TTS model family
 * (``qwen3-tts``, ``xtts-v2``) and defaults to ``None`` rather than ``sdxl``,
 * and ``target_style`` is ignored. Per-clip language and accent labels belong
 * in the stage's manifest rows, not here.
 */
export interface TargetProfile {
  checkpoint?: string | null;
  modality?: "image" | "speech";
  target_backend?: string | null;
  target_category?:
    | ("identity" | "wardrobe" | "pose_composition" | "setting" | "concept")
    | ("voice" | "accent" | "language" | "speaking_style");
  target_style?: "photo" | "anime";
}
/**
 * POST /config — render trainer configs for an export directory.
 */
export interface ForgeRequest {
  base_model?: string | null;
  category?: ("identity" | "wardrobe" | "pose_composition" | "setting" | "concept") | null;
  collect_captions?: boolean;
  dry_run?: boolean;
  export_dir: string;
  output_name?: string | null;
  overrides?: ParamOverrides;
  path_map?: {
    [k: string]: string;
  };
  trainer: "kohya" | "onetrainer" | "diffusers";
  trigger?: string | null;
}
/**
 * Optional user overrides; anything unset keeps the heuristic value.
 */
export interface ParamOverrides {
  batch_size?: number | null;
  epochs?: number | null;
  network_alpha?: number | null;
  network_dim?: number | null;
  optimizer?: string | null;
  precision?: string | null;
  repeats?: number | null;
  resolution?: number | null;
  scheduler?: string | null;
  text_encoder_lr?: number | null;
  unet_lr?: number | null;
}
/**
 * Everything a caller (CLI, UI) needs to show or run the forged config.
 */
export interface ForgeResult {
  base_model: string;
  captions_collected?: number;
  dataset: DatasetInfo;
  export_dir: string;
  files: GeneratedFile[];
  out_dir: string;
  output_name: string;
  params: TrainingParams;
  trainer: "kohya" | "onetrainer" | "diffusers";
  trigger: string;
  warnings?: string[];
}
/**
 * One rendered file. ``name`` is relative to the export dir; ``path`` is
 * the absolute location once written (None on dry runs).
 */
export interface GeneratedFile {
  content: string;
  name: string;
  path?: string | null;
}
/**
 * POST /inspect — look at an export dir without writing anything.
 */
export interface InspectRequest {
  category?: ("identity" | "wardrobe" | "pose_composition" | "setting" | "concept") | null;
  export_dir: string;
}
/**
 * One line of the curator's ``manifest.jsonl`` (the fields forge consumes).
 *
 * Unknown keys are ignored so a minor-version manifest with extra columns
 * still parses; a major-version bump is rejected up front in
 * :func:`argus_forge.manifest.read_manifest`.
 */
export interface ManifestRow {
  abs_path: string;
  exported_path?: string | null;
  manifest_version: string;
  pose_cluster?: number | null;
  pose_labels?: PoseLabels | null;
  primary_face_cluster?: string | null;
  primary_face_pose?: string | null;
  rel_path: string;
  score?: number;
  similar_group?: number;
  target_profile?: TargetProfile;
}
/**
 * The primary person's coarse body-pose labels on a curator 2.7+ row (argus-puppet's rules).
 *
 * Plain strings, not literals: ``unknown`` is a real reading (the joints a rule
 * needs were not confident), and a value a newer puppet adds must not make a
 * manifest unreadable. Forge only counts these; it never re-derives them.
 */
export interface PoseLabels {
  arms?: string | null;
  facing?: string | null;
  stance?: string | null;
}
/**
 * POST /run's 409 body when a run is already active (queued for its GPU lease, or running).
 *
 * ``detail`` is the human-readable message, a string like every other forge
 * error; ``code`` is always ``run_active``. The Idempotency-Key 409s are plain
 * ``{"detail": ...}`` with no ``code``.
 */
export interface RunActiveError {
  active_run: ActiveRun;
  code?: "run_active";
  detail: string;
}
/**
 * The LoRA a succeeded run left behind (``RunState.lora``, GET /run/{id}/lora).
 *
 * Located from the forged config the run executed (kohya's ``output_dir`` +
 * ``output_name``, diffusers' ``--output_dir``), so a caller never has to know
 * a trainer's output layout, and hashed by forge once the trainer has exited.
 */
export interface RunArtifact {
  export_path?: string | null;
  path: string;
  sha256: string;
  size_bytes: number;
}
/**
 * One NDJSON line streamed from a run.
 *
 * ``run_id`` (the training_run_id) is stable for the whole run and is the join
 * key for downstream eval (argus-proof). ``type`` selects which fields are set:
 * ``start`` carries ``command`` + ``cwd``; ``log`` a line of trainer output in
 * ``message``; ``exit`` the ``returncode``; ``error`` a failure ``message``.
 * ``cancelled`` is the terminal event for a run stopped by request — distinct
 * from ``error`` so a consumer never mistakes a user cancel for a failure.
 */
export interface RunEvent {
  command?: string[] | null;
  cwd?: string | null;
  message?: string | null;
  returncode?: number | null;
  run_id: string;
  type: "start" | "log" | "exit" | "error" | "cancelled";
}
/**
 * POST /run — execute a forged trainer config by shelling out to its train.sh.
 */
export interface RunRequest {
  dry_run?: boolean;
  env?: {
    [k: string]: string;
  };
  export_dir: string;
  trainer: "kohya" | "onetrainer" | "diffusers";
}
/**
 * A run's status in the server's job registry (GET /run/{id}, GET /runs).
 *
 * Outlives the connection that started the run, so a caller can poll for the
 * terminal ``status`` + ``returncode`` (the argus-proof handoff) or reconnect
 * to the live stream by ``run_id`` long after the launching request is gone.
 */
export interface RunState {
  command?: string[];
  /**
   * Per-file SHA-256 hex digest map of the config files the trainer was launched with, keyed by path relative to the export (e.g. {'forge/kohya/config.toml': '<hex>'}). Null on a record saved before this field existed.
   */
  config_sha256?: {
    [k: string]: string;
  } | null;
  cwd?: string | null;
  ended_at?: string | null;
  export_dir: string;
  lora?: RunArtifact | null;
  message?: string | null;
  returncode?: number | null;
  run_id: string;
  started_at: string;
  status: "running" | "succeeded" | "failed" | "cancelled";
  trainer: "kohya" | "onetrainer" | "diffusers";
}
/**
 * Catalogue entry for GET /trainers.
 */
export interface TrainerInfo {
  entrypoint?: string | null;
  files: string[];
  id: "kohya" | "onetrainer" | "diffusers";
  label: string;
  notes: string;
}
