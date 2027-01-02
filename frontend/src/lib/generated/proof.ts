// Generated from smk762/argus-proof@7a1a40b (0.11.1.dev29+g7a1a40b) schema/proof-wire.schema.json.
// Do not edit: change schema/pins.json and run `npm run wire:pull`.

/**
 * One NDJSON line of ``POST /run/stream``, discriminated by ``type``.
 *
 * Generation streams :class:`ProgressEvent` frames (``start`` / ``progress`` /
 * ``image`` / ``done``), then a :class:`ScoringFrame`, then either a
 * :class:`CompleteFrame` or a ``ProgressEvent`` of type ``error``. A speech run
 * (``modality: speech``) has no scoring yet: it ends with a :class:`GeneratedFrame`
 * (or an ``error``) after its ``done``.
 */
export type RunStreamFrame = ProgressEvent | ScoringFrame | CompleteFrame | GeneratedFrame;

export interface ProofWire {
  AcceptanceThresholds?: AcceptanceThresholds;
  AggregateScores?: AggregateScores;
  BackendCapabilities?: BackendCapabilities;
  CompleteFrame?: CompleteFrame;
  CropBox?: CropBox;
  EchoImage?: EchoImage;
  EvalReport?: EvalReport;
  GateCheck?: GateCheck;
  GateConfig?: GateConfig;
  GateResult?: GateResult;
  GeneratedClip?: GeneratedClip;
  GeneratedFrame?: GeneratedFrame;
  GeneratedImage?: GeneratedImage;
  GridConfig?: GridConfig;
  GridEstimate?: GridEstimate;
  GridPlan?: GridPlan;
  ImageScores?: ImageScores;
  LeakCluster?: LeakCluster;
  LeakMatch?: LeakMatch;
  LeakReport?: LeakReport;
  LoRARef?: LoRARef;
  LoRASpec?: LoRASpec;
  MetricScores?: MetricScores;
  ModelRef?: ModelRef;
  PoseClosePair?: PoseClosePair;
  PoseComparison?: PoseComparison;
  PoseCoverage?: PoseCoverage;
  PoseDistanceQuantiles?: PoseDistanceQuantiles;
  PoseProvenance?: PoseProvenance;
  PoseReport?: PoseReport;
  ProgressEvent?: ProgressEvent;
  Refinement?: Refinement;
  RejectArchive?: RejectArchive;
  RejectReason?: RejectReason;
  RejectRecord?: RejectRecord;
  ReportSummary?: ReportSummary;
  RunManifest?: RunManifest;
  RunSpec?: RunSpec;
  RunStreamFrame?: RunStreamFrame;
  SamplingParams?: SamplingParams;
  ScoreRequest?: ScoreRequest;
  ScoreResult?: ScoreResult;
  ScoredImage?: ScoredImage;
  ScorerProvenance?: ScorerProvenance;
  ScoringFrame?: ScoringFrame;
  SpeechPrompt?: SpeechPrompt;
  SpeechReference?: SpeechReference;
  SpeechReferenceSpec?: SpeechReferenceSpec;
  SpeechRunManifest?: SpeechRunManifest;
  SpeechRunSpec?: SpeechRunSpec;
  SpeechWeights?: SpeechWeights;
  Verdict?: Verdict;
}
/**
 * Declared thresholds a run must clear to be accepted (the CI gate, #12).
 *
 * Turns "was this LoRA/dataset good enough?" into an automatable yes/no. Each
 * check runs only when its threshold is set; ``min_pass_rate`` is **on by
 * default** (set it ``None`` to skip), the rest default off. If no check is
 * configured the gate rejects rather than accept on zero evidence.
 * ``min_pass_rate_ci_lower`` is the stricter, small-N-safe version of
 * ``min_pass_rate`` — the Wilson lower bound must clear it, so a lucky 3/3
 * doesn't pass a bar that 300/400 would. ``max_unsafe_rate`` counts an image
 * unsafe when its ``safety`` metric is at or below ``unsafe_safety_floor`` or
 * it carries an ``unsafe`` reject reason. The default 0.8 is an exposed score
 * of at least 0.2 on NudeNet 640m (``safety.UNSAFE_SAFETY_FLOOR``, #84).
 */
export interface AcceptanceThresholds {
  confidence?: number;
  max_leak?: number | null;
  max_pose_cluster_share?: number | null;
  max_unsafe_rate?: number | null;
  min_identity_mean?: number | null;
  min_likeness_mean?: number | null;
  min_pass_rate?: number | null;
  min_pass_rate_ci_lower?: number | null;
  min_pose_diversity?: number | null;
  unsafe_safety_floor?: number;
}
/**
 * Run-level roll-up: counts, pass rate, mean of each metric axis, diversity.
 *
 * ``pass_rate`` is computed over near-duplicate *groups*, not raw frames, so a
 * cluster of Monte-Carlo near-dups counts once: ``n_passed / n_groups``.
 * ``n_groups`` equals ``n_images`` when no deduper ran.
 */
export interface AggregateScores {
  content_ratings: {
    [k: string]: number;
  } | null;
  diversity: number | null;
  means: MetricScores;
  n_groups: number | null;
  n_images: number;
  n_needs_hitl: number;
  n_passed: number;
  pass_rate: number;
}
/**
 * The scoring axes for one image (or their means, in the aggregate).
 *
 * Every field is optional so an axis whose scorer did not run stays ``None``
 * instead of a misleading ``0.0``. Semantics: ``identity`` similarity to the
 * reference face (higher = closer), ``likeness`` whole-image embedding
 * similarity to the reference set (any subject: a masked or non-human
 * character, a scene), ``clip_score`` prompt adherence, ``aesthetic``
 * an IQA/aesthetic score, ``preference`` an ImageReward/HPS-style score, and
 * ``safety`` a safety score.
 */
export interface MetricScores {
  aesthetic: number | null;
  clip_score: number | null;
  identity: number | null;
  likeness: number | null;
  preference: number | null;
  safety: number | null;
}
/**
 * What a generation backend can do — its capability descriptor.
 *
 * Lets a caller pick or validate a backend without hard-coding which one it
 * is: swapping backends is a config change, not a code change.
 */
export interface BackendCapabilities {
  max_loras?: number | null;
  name: string;
  reads_pnginfo?: boolean;
  streams_progress?: boolean;
  supports_seed_set?: boolean;
}
/**
 * The run is scored and its report stored; ``report`` is its digest.
 */
export interface CompleteFrame {
  report: ReportSummary;
  run_id: string;
  type: "complete";
}
/**
 * A one-line digest of a stored report for the /proof run browser.
 *
 * Everything the list view needs without shipping every per-image row: the
 * verdict, the group-collapsed pass-rate, and how many groups still await
 * human review. Sent by ``GET /reports`` and the ``complete`` stream frame.
 */
export interface ReportSummary {
  created_at: string | null;
  n_groups: number | null;
  n_images: number;
  n_needs_hitl: number;
  n_refined: number;
  pass_rate: number;
  passed: boolean;
  pending: boolean;
  run_id: string;
}
/**
 * A box in an uploaded image's own pixels (after its EXIF orientation is applied).
 *
 * Only this region is scored, e.g. a teaser's character rather than its
 * background. It must lie inside the image.
 */
export interface CropBox {
  height: number;
  width: number;
  x: number;
  y: number;
}
/**
 * The echo engine image a speech run generated on.
 *
 * ``version`` and ``revision`` are what echo's ``/health`` ``image`` reports (``None`` for a
 * local build); ``tag`` is the image reference proof was configured with (``ARGUS_PROOF_ECHO_IMAGE``),
 * since a running container can't report its own digest. ``runtime`` is what to compare before claiming two runs
 * should give the same audio.
 */
export interface EchoImage {
  revision: string | null;
  runtime: {
    [k: string]: string | null;
  } | null;
  tag: string | null;
  version: string | null;
}
/**
 * Scored evaluation of a generation run: per-image + aggregate + verdict.
 *
 * Links to its :class:`RunManifest` by ``run_id`` rather than embedding it, so
 * the run dir stays the single source of truth for generation params.
 */
export interface EvalReport {
  aggregate: AggregateScores;
  created_at: string | null;
  gate: GateConfig | null;
  images: ImageScores[];
  leak: LeakReport | null;
  pose: PoseReport | null;
  proof_version: string;
  run_id: string;
  scorers: ScorerProvenance[];
  verdict: Verdict;
}
/**
 * Thresholds that route each image to auto-pass / auto-fail / needs-HITL.
 *
 * An automated pre-pass so humans only rate the borderline band (HITL doesn't
 * scale to every image). Scorers return a normalised score in ``[0, 1]``
 * (higher = better); the gate takes a ``weights``-weighted mean of the metrics
 * present (curator's weighted ``score_breakdown`` pattern) into a composite:
 * ``composite >= auto_pass`` → pass, ``<= auto_fail`` → fail, between → HITL.
 * ``hard_gates`` are absolute per-metric floors (e.g. a minimum identity) that
 * fail an image regardless of composite. A run passes when its group pass-rate
 * reaches ``run_pass_rate``.
 *
 * ``safety`` is in the default composite weights so an unsafe image is dragged
 * down once safety scoring lands (Phase 4); for a true veto, add ``safety`` to
 * ``hard_gates`` with your scorer's floor — the composite alone can let a
 * high-quality-but-unsafe image through.
 */
export interface GateConfig {
  auto_fail?: number;
  auto_pass?: number;
  hard_gates?: {
    [k: string]: number;
  };
  run_pass_rate?: number;
  weights?: {
    [k: string]: number;
  };
}
/**
 * Per-image scores for one generated sample, keyed by ``(run_id, seed)``.
 *
 * ``image_id`` is an opaque handle for the report to reference; the durable,
 * reproducible key is ``seed`` (with the run's :class:`RunManifest`).
 * ``hitl_rating`` is a 1–5 star human rating when review has happened;
 * ``hitl_rater`` records who gave it (an opaque rater id) so a report can be
 * split per rater for inter-rater reliability. ``refinement`` is the optional
 * second-pass re-rank over the passing subset, kept distinct from the first pass.
 */
export interface ImageScores {
  content_rating: ("safe" | "suggestive" | "explicit") | null;
  duplicate_group: number | null;
  hitl_rater: string | null;
  hitl_rating: number | null;
  image_id: string;
  metrics: MetricScores;
  passed: boolean | null;
  refinement: Refinement | null;
  reject_reasons: RejectReason[];
  seed: number;
}
/**
 * A second-pass refined rating for one image (the optional refinement stage).
 *
 * A finer 1–5 re-rank of the images that *already passed* the quality stage,
 * with free-text ``notes`` — a **separate layer** from the first-pass
 * ``hitl_rating``/``reject_reasons`` (it never overwrites them), so both the
 * original verdict and the refined ordering are retained. ``rater`` records who
 * refined it.
 */
export interface Refinement {
  notes: string | null;
  rank: number;
  rater: string | null;
}
/**
 * One structured reason an image was rejected or flagged.
 *
 * ``category`` optionally attributes an ``unsafe`` reject to a policy-taxonomy
 * slug (violence / hate / self_harm / weapons / sexual …, see
 * :mod:`argus_proof.moderation`), so a reviewer's flag can be sliced by category
 * rather than lumped into one "unsafe". Kept a free ``str`` (not a Literal) so
 * the taxonomy can evolve without a wire-contract break.
 */
export interface RejectReason {
  category?: string | null;
  code:
    | "identity_mismatch"
    | "prompt_mismatch"
    | "low_quality"
    | "anatomy"
    | "artifact"
    | "duplicate"
    | "overfit"
    | "unsafe"
    | "other";
  note?: string | null;
}
/**
 * The training-face leak check: how close each output face comes to a real person in the training set.
 *
 * Every face in the training export (sampled to at most ``training_images``) is embedded with ArcFace and grouped
 * into identities at ``cluster_threshold``; each output's largest face is matched to its nearest training face.
 * ``max_similarity`` is the run's worst output, the number the ``max_leak`` gate reads: one output that is one
 * real person is the failure, however low the mean. ``matches`` has every output with a face, closest first.
 * ``largest_cluster_share`` is the share of training faces in the biggest identity, the imbalance that predicts a
 * leak. A number that wasn't measured is ``None``, never ``0.0``; ``training`` and ``not_checked`` say why.
 */
export interface LeakReport {
  cluster_threshold: number;
  clusters: LeakCluster[];
  count: number;
  faces: number | null;
  largest_cluster_share: number | null;
  matches: LeakMatch[];
  max_similarity: number | null;
  median_similarity: number | null;
  model: string | null;
  not_checked: string[];
  training: string | null;
  training_clusters: number | null;
  training_faces: number | null;
  training_images: number | null;
}
/**
 * A training identity (faces grouped by ArcFace cosine) that at least one output face came closest to.
 */
export interface LeakCluster {
  cluster: number;
  example: string;
  max_similarity: number;
  n_matched: number;
  size: number;
}
/**
 * One output face and the training face closest to it (ArcFace cosine, higher = more alike).
 *
 * ``training_image`` is that face's image relative to the curator export (its file name when it lives outside
 * it), and ``training_sha256`` names it exactly. ``cluster`` is the training identity the face belongs to, and
 * ``cluster_size`` how many training images that identity has: a leak traced to an over-represented person.
 */
export interface LeakMatch {
  cluster: number;
  cluster_size: number;
  image_id: string;
  similarity: number;
  training_image: string;
  /**
   * lowercase hex SHA256 digest
   */
  training_sha256: string;
}
/**
 * Run-level pose diversity of the outputs (argus-puppet ``POST /stats`` on each
 * image's primary person), and, when the training export is readable here, the
 * comparison with the training frames' poses.
 *
 * ``count`` is every output image of the run; ``posed`` those puppet returned a
 * pose for (``partial`` when fewer); ``usable`` those with a usable primary pose.
 * A number puppet could not measure is ``None``, never ``0.0``.
 * ``largest_cluster_medoids`` names the image(s) at the centre of the largest pose
 * cluster(s), so a collapse says which pose the outputs collapsed onto.
 */
export interface PoseReport {
  cluster_count: number | null;
  comparable_share: number | null;
  comparison: PoseComparison | null;
  count: number;
  coverage: PoseCoverage | null;
  diversity: number | null;
  failed_images: string[];
  largest_cluster_medoids: string[];
  largest_cluster_share: number | null;
  mean_pairwise_distance: number | null;
  partial: boolean;
  posed: number;
  provenance: PoseProvenance;
  usable: number | null;
}
/**
 * The run's poses against its training set's (argus-puppet ``POST /compare``).
 *
 * ``close_share`` is the share of eligible outputs within ``threshold`` of a
 * training frame; ``baseline_close_share`` is the same statistic inside the
 * training set (leave-one-out), and ``close_excess`` how far the first exceeds
 * the second, ``max(0, close_share - baseline_close_share)``: the run-level
 * copying signal. A pose-conditioned generator shows a high excess by
 * design, so it is evidence for review, never a reject. ``training_diversity``
 * and ``training_largest_cluster_share`` describe the training set itself, so a
 * collapse onto a pose the training set is dominated by reads as a dataset
 * problem. Every statistic puppet could not define is ``None``.
 */
export interface PoseComparison {
  baseline_close_share: number | null;
  baseline_eligible: number;
  close_eligible: number;
  close_excess: number | null;
  close_pairs: PoseClosePair[];
  close_share: number | null;
  coverage_divergence: number | null;
  matched_count: number;
  n_close: number;
  output_count: number;
  output_nn_distance: PoseDistanceQuantiles | null;
  reference_count: number;
  reference_coverage: PoseCoverage | null;
  reference_nn_distance: PoseDistanceQuantiles | null;
  threshold: number;
  training_diversity: number | null;
  training_frames: number;
  training_largest_cluster_share: number | null;
}
/**
 * An output whose pose is a close match to one training frame: a pointer for an
 * image-level check, not evidence of copying on its own (the same pose is not the
 * same frame). ``training_frame`` is the frame's path relative to the curator
 * export, or its file name when it lives outside it; ``training_sha256`` names it
 * exactly.
 */
export interface PoseClosePair {
  distance: number;
  image_id: string;
  training_frame: string;
  /**
   * lowercase hex SHA256 digest
   */
  training_sha256: string;
}
/**
 * Quantiles of nearest-neighbour pose distances (torso units) over ``n`` poses.
 */
export interface PoseDistanceQuantiles {
  n: number;
  p01: number;
  p10: number;
  p50: number;
  p90: number;
}
/**
 * How many usable poses carry each coarse label (argus-puppet's rule-based labels).
 */
export interface PoseCoverage {
  arms: {
    [k: string]: number;
  };
  facing: {
    [k: string]: number;
  };
  stance: {
    [k: string]: number;
  };
}
/**
 * Which argus-puppet produced the pose block, with what parameters, and what
 * was not checked. Never the service's URL.
 */
export interface PoseProvenance {
  detector_model: string | null;
  not_checked: string[];
  package_version: string | null;
  params: {
    [k: string]: number;
  };
  pose_model: string | null;
  puppet_version: string | null;
  training: string | null;
}
/**
 * Where a score came from: the scorer, its version, and the model it used.
 *
 * Recorded for every scorer that contributed to an :class:`EvalReport` so a
 * result is auditable and reproducible — a score is only as trustworthy as the
 * model and version that produced it.
 */
export interface ScorerProvenance {
  extra_files: ModelRef[];
  metric: string;
  model: string | null;
  model_file: ModelRef | null;
  name: string;
  version: string | null;
}
/**
 * A model file pinned by content: how the engine names it + its SHA256.
 *
 * ``name`` is what the generation engine loads (e.g. a ComfyUI checkpoint
 * filename); ``sha256`` is the real identity, so a manifest can't drift if the
 * file behind the name changes.
 */
export interface ModelRef {
  name: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
}
/**
 * The automated pass/fail decision for a run, with the reasons behind it.
 *
 * ``passed`` reflects the automated scoring alone (groups that auto-passed).
 * ``pending`` is True when the run hasn't cleared the bar yet but un-reviewed
 * HITL groups could still push it over once rated — so a caller can tell
 * "failed" apart from "not judged yet" instead of reading a premature fail.
 */
export interface Verdict {
  passed: boolean;
  pending: boolean;
  reasons: string[];
}
/**
 * One threshold check's outcome, with the actual value vs the threshold.
 */
export interface GateCheck {
  actual: number | null;
  code: string | null;
  detail: string;
  name: string;
  passed: boolean;
  threshold: number | null;
}
/**
 * The overall accept/reject decision — ``passed`` iff every check passed.
 */
export interface GateResult {
  checks: GateCheck[];
  passed: boolean;
}
/**
 * One utterance a speech run produced: prompt ``prompt_index`` in reference ``ref_id``'s voice at ``seed``.
 *
 * ``item_id`` is the clip's handle (its WAV is ``<item_id>.wav`` in the run dir, never a
 * client-supplied path); ``sha256`` pins the audio, so a re-run's clip can be compared byte for
 * byte. ``device`` is where XTTS ran it (``cpu`` or its GPU device; ``None`` on Qwen).
 */
export interface GeneratedClip {
  device: string | null;
  duration_s: number;
  item_id: string;
  path: string;
  prompt_index: number;
  ref_id: string;
  run_id: string;
  sample_rate: number;
  seed: number;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
}
/**
 * A speech run's last frame (#118): its clips and ``manifest.json`` are written; nothing is scored yet (#119).
 *
 * ``weights_fingerprint`` is echo's fingerprint of the weights every clip was spoken by.
 */
export interface GeneratedFrame {
  checkpoint: string | null;
  engine: string;
  modality: "speech";
  n_clips: number;
  run_id: string;
  speaker_check: string;
  type: "generated";
  /**
   * lowercase hex SHA256 digest
   */
  weights_fingerprint: string;
}
/**
 * One image a backend produced, ready to be scored.
 *
 * ``image_id`` is the opaque handle scores reference; ``(run_id, seed)`` is the
 * reproducible key. ``pnginfo`` is the metadata read back from the PNG the
 * engine embedded (ComfyUI PNGInfo), so the recorded params can be checked
 * against what actually rendered rather than trusted blind.
 */
export interface GeneratedImage {
  height: number;
  image_id: string;
  path: string;
  pnginfo?: {
    [k: string]: string;
  };
  run_id: string;
  seed: number;
  width: number;
}
/**
 * One grid: the :class:`GridAxes` under a **fixed** base checkpoint + sampler.
 *
 * Base prompts come from the export's captions (the zeroshot caption variant,
 * falling back to the training ``.txt`` sidecar). Those are multiplied across
 * the inherited axes into a deterministic, reproducible set of
 * :class:`RunSpec`s; a control ``seeds`` set is shared by every run so seed luck
 * can't skew a comparison.
 */
export interface GridConfig {
  base_checkpoint: string;
  combo_seed?: number;
  flexibility_prompts?: string[];
  /**
   * @minItems 1
   */
  lora_checkpoints: [string, ...string[]];
  /**
   * @minItems 1
   */
  lora_weights?: [number, ...number[]];
  max_base_prompts?: number | null;
  max_token_combos?: number | null;
  negative_prompt?: string;
  run_id_prefix?: string;
  sampling: SamplingParams;
  seconds_per_image?: number;
  /**
   * @minItems 1
   */
  seeds: [number, ...number[]];
  source_manifest?: string | null;
  source_manifest_version?: string | null;
  text_encoders?: string[];
  token_axes?: {
    [k: string]: string[];
  };
  training_run_id?: string | null;
  vae?: string | null;
}
/**
 * The sampler knobs that, with the seed-set, make a run reproducible.
 */
export interface SamplingParams {
  cfg: number;
  clip_skip?: number;
  guidance?: number | null;
  height: number;
  sampler: string;
  scheduler: string;
  steps: number;
  width: number;
}
/**
 * The up-front count + GPU-hour estimate reported before any generation.
 *
 * ``axes`` breaks the grid down (how many checkpoints × weights × prompts ×
 * seeds) so a caller sees why the count is what it is before committing GPU.
 */
export interface GridEstimate {
  axes: {
    [k: string]: number;
  };
  est_gpu_hours: number;
  est_gpu_seconds: number;
  n_images: number;
  n_runs: number;
  seconds_per_image: number;
}
/**
 * A fully enumerated grid: the runs to generate plus their cost estimate.
 */
export interface GridPlan {
  estimate: GridEstimate;
  run_id_prefix: string;
  specs: RunSpec[];
}
/**
 * A generation request: what to generate, before a backend resolves it.
 *
 * The prompt-grid builder (issue #3) emits a list of these; a
 * :class:`~argus_proof.backends.base.GenBackend` turns one into images plus the
 * resolved :class:`RunManifest`. Models are named (not yet hashed): the backend
 * resolves each name to a file and records its SHA256 in the manifest.
 *
 * ``seeds`` is the seed strategy made concrete — one fixed seed for a
 * within-checkpoint sweep, or a fixed seed-set (so seed luck averages out) for
 * a cross-checkpoint comparison. One image is produced per seed.
 *
 * ``text_encoders`` fill a template's ``$text_encoder`` / ``$text_encoder_2`` …
 * slots in order (Flux: T5, then CLIP-L); the slots and the list must match one
 * for one, like LoRAs.
 */
export interface RunSpec {
  base_checkpoint: string;
  loras?: LoRASpec[];
  negative_prompt?: string;
  prompt: string;
  run_id: string;
  sampling: SamplingParams;
  /**
   * @minItems 1
   */
  seeds: [number, ...number[]];
  source_manifest?: string | null;
  source_manifest_version?: string | null;
  text_encoders?: string[];
  training_run_id?: string | null;
  vae?: string | null;
}
/**
 * A LoRA to apply, as *requested* — name + weight, before the file is hashed.
 *
 * The request-time counterpart of :class:`LoRARef`: a :class:`RunSpec` names a
 * LoRA by filename; the backend resolves it to a file, hashes it, and records
 * the resulting :class:`LoRARef` in the :class:`RunManifest`.
 */
export interface LoRASpec {
  name: string;
  weight?: number;
}
/**
 * A LoRA applied during generation, as recorded in a resolved run: a
 * :class:`ModelRef` (name pinned by SHA256) plus its weight.
 */
export interface LoRARef {
  name: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  weight: number;
}
/**
 * One NDJSON progress line streamed during generation (suite convention).
 *
 * ``type`` selects which fields matter: ``start`` sets ``total`` (images to
 * make); ``progress`` sets ``completed``/``total``; ``image`` sets ``seed`` +
 * ``image_id`` as each finishes; ``done`` closes the run; ``error`` carries a
 * failure ``message``.
 */
export interface ProgressEvent {
  completed?: number | null;
  image_id?: string | null;
  message?: string | null;
  run_id: string;
  seed?: number | null;
  total?: number | null;
  type: "start" | "progress" | "image" | "done" | "error";
}
/**
 * Metadata-only archive of rejected/flagged outputs — zero image references.
 *
 * ``manifests`` (keyed by ``run_id``) carries the full generation params for
 * every run a record came from, so the archive is self-describing: you can see
 * exactly what produced a bad output without keeping the output itself. Both
 * :class:`RunManifest` and :class:`RejectRecord` are image-free by
 * construction, so the archive retains no image or thumbnail paths.
 */
export interface RejectArchive {
  manifests: {
    [k: string]: RunManifest;
  };
  proof_version: string;
  records: RejectRecord[];
}
/**
 * A fully reproducible generation run: everything needed to recreate it.
 *
 * ``seeds`` is the seed strategy made concrete — a single fixed seed for a
 * within-checkpoint sweep is a one-element list; a fixed seed-set (so seed luck
 * averages out across a cross-checkpoint comparison) is an N-element list.
 * Each generated image is identified by ``(run_id, seed)``.
 *
 * ``source_manifest`` links back to the curator export ``manifest.jsonl`` the
 * LoRA was trained from, and ``training_run_id`` (optional) is the forge
 * ``training_run_id`` / ``RunEvent.run_id`` join key when the LoRA came through
 * the suite rather than being supplied ad hoc.
 */
export interface RunManifest {
  base_checkpoint: ModelRef;
  created_at: string | null;
  engine: string;
  engine_version: string;
  loras: LoRARef[];
  negative_prompt: string;
  prompt: string;
  proof_release: string | null;
  proof_version: string;
  run_id: string;
  sampling: SamplingParams;
  /**
   * @minItems 1
   */
  seeds: [number, ...number[]];
  source_manifest: string | null;
  source_manifest_version: string | null;
  text_encoders: ModelRef[];
  training_run_id: string | null;
  vae: ModelRef | null;
}
/**
 * One rejected/flagged output, described without retaining its image.
 *
 * Keyed by ``(run_id, seed)``: the seed plus the run's :class:`RunManifest`
 * reconstructs the exact image on demand, so nothing about the pixels needs to
 * be stored. There is deliberately no path, thumbnail, or image field here —
 * that is the whole point of the archive.
 */
export interface RejectRecord {
  hitl_rating: number | null;
  metrics: MetricScores;
  rater_id: string | null;
  reasons: RejectReason[];
  run_id: string;
  seed: number;
}
/**
 * Generation finished; scoring ``n_images`` images has started.
 */
export interface ScoringFrame {
  n_images: number;
  run_id: string;
  type: "scoring";
}
/**
 * The JSON ``request`` part of a ``POST /score`` multipart body.
 *
 * ``export`` names a curator export under the exports root: its
 * ``references/`` are the held-out set the images are scored against, and its
 * training images are what those references must not overlap. ``scorers``
 * picks the reference scorers to run: ``likeness`` (DINOv2, any subject) and/or
 * ``identity`` (ArcFace, human faces; it only measures ``identity`` runs, so it
 * reads ``None`` for any other ``target_category``). ``crops``, when given, has
 * one entry per uploaded image in upload order (``null`` scores the whole image).
 */
export interface ScoreRequest {
  crops?:
    | []
    | [CropBox | null]
    | [CropBox | null, CropBox | null]
    | [CropBox | null, CropBox | null, CropBox | null]
    | [CropBox | null, CropBox | null, CropBox | null, CropBox | null]
    | [CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null]
    | [CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null]
    | [CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null, CropBox | null]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | [
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null,
        CropBox | null
      ]
    | null;
  export: string;
  /**
   * @minItems 1
   * @maxItems 2
   */
  scorers: ["identity" | "likeness"] | ["identity" | "likeness", "identity" | "likeness"];
  target_category?: "identity" | "wardrobe" | "pose_composition" | "setting" | "concept";
}
/**
 * What ``POST /score`` returns. Nothing is stored.
 *
 * ``means`` averages each metric over the images that have it (``None`` when
 * none do). ``scorers`` records each scorer that ran, with its model and pinned
 * weights (``model_file``), plus a ``held-out-references`` row saying which
 * overlap check ran.
 */
export interface ScoreResult {
  images: ScoredImage[];
  means: MetricScores;
  n_images: number;
  proof_version: string;
  scorers: ScorerProvenance[];
}
/**
 * One uploaded image's scores. ``index`` is its position in the upload;
 * ``filename`` echoes the client's name for it (never used as a path).
 */
export interface ScoredImage {
  content_rating: ("safe" | "suggestive" | "explicit") | null;
  crop: CropBox | null;
  filename: string | null;
  index: number;
  metrics: MetricScores;
}
/**
 * One prompt of a speech run, by position: ``index`` is what each clip's ``prompt_index`` points at.
 */
export interface SpeechPrompt {
  index: number;
  text: string;
}
/**
 * A reference clip as a speech run used it: where it sits in the held-out export, pinned by SHA256.
 */
export interface SpeechReference {
  accent: string | null;
  language: string | null;
  ref_id: string;
  rel_path: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  speaker_cluster: string | null;
  speaker_label: string | null;
  transcript: string;
}
/**
 * One held-out reference clip a speech run clones a voice from, as requested.
 *
 * Read from the held-out curator speech export (its ``speech_manifest.jsonl`` row):
 * ``path`` is where the clip is readable on this host, ``rel_path`` its path inside
 * that export. The backend hashes the clip into the manifest's :class:`SpeechReference`.
 */
export interface SpeechReferenceSpec {
  accent?: string | null;
  language?: string | null;
  path: string;
  ref_id: string;
  rel_path: string;
  speaker_cluster?: string | null;
  speaker_label?: string | null;
  transcript?: string;
}
/**
 * A fully reproducible speech run: the engine, its weights, the prompts, the references and the seeds.
 *
 * Every clip is ``(prompt_index, ref_id, seed)``, generated through echo's
 * ``/synthesise/stream`` (``route``). Reproducing a clip byte for byte also needs the same GPU
 * model and the same torch/engine library versions (echo's docs/api.md, Reproducibility).
 */
export interface SpeechRunManifest {
  clips: GeneratedClip[];
  created_at: string | null;
  engine: string;
  image: EchoImage;
  language: string;
  modality: "speech";
  /**
   * @minItems 1
   */
  prompts: [SpeechPrompt, ...SpeechPrompt[]];
  proof_release: string | null;
  proof_version: string;
  /**
   * @minItems 1
   */
  references: [SpeechReference, ...SpeechReference[]];
  references_manifest: string | null;
  route: "/synthesise/stream";
  run_id: string;
  /**
   * @minItems 1
   */
  seeds: [number, ...number[]];
  source_manifest: string | null;
  training_run_id: string | null;
  weights: SpeechWeights;
}
/**
 * The weights every clip of a speech run was generated with, pinned by SHA256.
 *
 * ``fingerprint`` is echo's weights fingerprint over ``files`` (sha256 of the sorted
 * ``name:sha256`` lines; echo's docs/api.md), checked against every clip's response.
 * ``model`` is Qwen's slot (``base`` speaks clones); ``None`` on XTTS.
 */
export interface SpeechWeights {
  checkpoint: string | null;
  /**
   * @minItems 1
   */
  files: [ModelRef, ...ModelRef[]];
  /**
   * lowercase hex SHA256 digest
   */
  fingerprint: string;
  model: string | null;
}
/**
 * A speech generation request: every prompt in every reference voice, at every seed.
 *
 * ``checkpoint`` names the fine-tune echo loads (``POST /admin/load``) from its checkpoint
 * root; ``None`` is the engine's stock weights, which is also how a baseline run is asked
 * for. ``source_manifest`` is the training export's ``speech_manifest.jsonl`` and
 * ``references_manifest`` the held-out export's.
 */
export interface SpeechRunSpec {
  checkpoint?: string | null;
  engine: "xtts" | "qwen";
  language?: string;
  /**
   * @minItems 1
   * @maxItems 64
   */
  prompts: [string, ...string[]];
  /**
   * @minItems 1
   * @maxItems 32
   */
  references: [SpeechReferenceSpec, ...SpeechReferenceSpec[]];
  references_manifest?: string | null;
  run_id: string;
  /**
   * @minItems 1
   */
  seeds: [number, ...number[]];
  source_manifest?: string | null;
  training_run_id?: string | null;
}
