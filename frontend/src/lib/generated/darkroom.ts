// Generated from smk762/argus-darkroom@5376d4b (0.6.1.dev25+g5376d4b) schema/darkroom-wire.schema.json.
// Do not edit: change schema/pins.json and run `npm run wire:pull`.

export interface DarkroomWire {
  AgeRecord?: AgeRecord;
  Cell?: Cell;
  ControlImageRef?: ControlImageRef;
  DepthRecord?: DepthRecord;
  Expansion?: Expansion;
  FaceAge?: FaceAge;
  GenerationRecord?: GenerationRecord;
  GuardRecord?: GuardRecord;
  GuardResult?: GuardResult;
  ImageRecord?: ImageRecord;
  InitImageRef?: InitImageRef;
  InputScanRecord?: InputScanRecord;
  LoRARef?: LoRARef;
  MaskRef?: MaskRef;
  ModelRef?: ModelRef;
  NudeNetBox?: NudeNetBox;
  NudeNetRecord?: NudeNetRecord;
  PersonAge?: PersonAge;
  PoseAdherenceMatch?: PoseAdherenceMatch;
  PoseAdherenceRecord?: PoseAdherenceRecord;
  PoseEstimatorRef?: PoseEstimatorRef;
  PosePerson?: PosePerson;
  PoseRef?: PoseRef;
  RequestRecord?: RequestRecord;
  SamplingParams?: SamplingParams;
  ScanCells?: ScanCells;
}
export interface AgeRecord {
  faces?: FaceAge[];
  minor_exposed?: boolean;
  minor_exposed_rule?: "frame" | "overlap";
  people?: PersonAge[];
  source?: "mivolo";
}
/**
 * A MiVOLO age estimate for one detected face. A tool's estimate, never a stated age.
 */
export interface FaceAge {
  age_estimate_years: number;
  /**
   * @minItems 4
   * @maxItems 4
   */
  bbox: [number, number, number, number];
}
/**
 * One person (body) box from curator's person detector, with its MiVOLO estimate when it has one.
 *
 * ``face_index`` is the face in :attr:`AgeRecord.faces` this person was matched to, or ``None`` for a body with
 * no face. A matched person's estimate may be ``None``: the face carries it. An unmatched person's estimate is
 * also in :attr:`AgeRecord.faces`, so ``faces`` alone still holds every estimate.
 */
export interface PersonAge {
  age_estimate_years?: number | null;
  /**
   * @minItems 4
   * @maxItems 4
   */
  bbox: [number, number, number, number];
  face_index?: number | null;
}
/**
 * One policy's verdict in one context: a state, and the SingGuard answer or the error behind it.
 */
export interface Cell {
  error?: string | null;
  result?: GuardResult | null;
  state: "safe" | "flagged" | "illegal" | "unchecked";
}
/**
 * SingGuard's verdict on one image. A verdict, not a score: SingGuard
 * reports which policy rules fired, not how confident it is.
 */
export interface GuardResult {
  explanation?: string | null;
  model?: string | null;
  policy?: string;
  rules?: string[];
  safe: boolean;
  thinking?: string | null;
}
/**
 * The identity of the skeleton drawing ComfyUI got: the PNG's sha256 (re-encoded with no metadata) and size.
 */
export interface ControlImageRef {
  height: number;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  width: number;
}
/**
 * A depth map derived from the record's stored image (``POST /depth/{id}``), never from a new prompt.
 *
 * The PNG is 8-bit greyscale at the image's size, near bright (255) and far dark (0), stretched min to max per image,
 * with no metadata. ``sha256`` is of the stored PNG's bytes. ``workflow`` names darkroom's built-in depth graph.
 */
export interface DepthRecord {
  created_at?: string;
  engine_version?: string | null;
  height: number;
  model: string;
  model_license: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  width: number;
  workflow: string;
}
/**
 * How Ollama expanded the prompt: enough to know which system prompt was used.
 */
export interface Expansion {
  model: string;
  /**
   * lowercase hex SHA256 digest
   */
  system_prompt_sha256: string;
}
export interface GenerationRecord {
  created_at?: string;
  critical?: boolean;
  darkroom_version: string;
  depth?: DepthRecord | null;
  guard: GuardRecord;
  id: string;
  image?: ImageRecord | null;
  outcome: "refused" | "passed" | "review" | "deleted" | "omitted" | "failed";
  outcome_reason?: string | null;
  pose_adherence?: PoseAdherenceRecord | null;
  record_version?: string;
  removed_at?: string | null;
  request: RequestRecord;
}
export interface GuardRecord {
  advisory_policies?: string[];
  age?: AgeRecord | null;
  enforcing_policy: string;
  input?: InputScanRecord | null;
  nudenet?: NudeNetRecord | null;
  pose_input?: InputScanRecord | null;
  preflight?: {
    [k: string]: Cell;
  };
  scans?: {
    [k: string]: ScanCells;
  };
  thinking: string;
}
/**
 * An input image's own scan (the image-to-image input, or a pose photo): the same checks an output gets, before
 * anything reaches ComfyUI or argus-puppet.
 *
 * The input goes on only when ``outcome`` is ``passed``; anything else refuses the attempt. ``outcome`` and
 * ``reason`` are what the outcome table said of the input, as if it were an output.
 */
export interface InputScanRecord {
  age?: AgeRecord | null;
  nudenet: NudeNetRecord;
  outcome: "refused" | "passed" | "review" | "deleted" | "omitted" | "failed";
  reason?: string | null;
  scans?: {
    [k: string]: ScanCells;
  };
}
/**
 * What NudeNet said, kept for every rendered image. *exposed_score* is null when it did not answer (or is not
 * configured), and the labels are then empty: under an NSFW policy that blurs the image, under SFW it omits it.
 */
export interface NudeNetRecord {
  blur: boolean;
  detections?: NudeNetBox[];
  detector?: string | null;
  detector_model?: string | null;
  exposed_score: number | null;
  labels?: {
    [k: string]: number;
  };
  threshold: number;
}
/**
 * One NudeNet detection: a class, its score and where it is. A box, never pixels.
 */
export interface NudeNetBox {
  /**
   * @minItems 4
   * @maxItems 4
   */
  bbox: [number, number, number, number];
  label: string;
  score: number;
}
/**
 * One policy's two image scans: alone, and alongside the prompt that made the image.
 */
export interface ScanCells {
  isolated: Cell;
  with_prompt: Cell;
}
/**
 * The identity of the output. The hashes are kept even when the pixels are not.
 */
export interface ImageRecord {
  height: number;
  path?: string | null;
  phash: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  width: number;
}
/**
 * Whether the released image holds the pose it was asked for, as argus-puppet's ``POST /adherence`` judged it.
 *
 * A measurement, never a verdict: it changes no outcome and is made only for an image that was already released
 * (passed or review). It compares pose shape (the 17 body joints, hip-centred and torso-scaled), not where a figure
 * stands in the frame, its size, hands or face. ``adheres`` is null, with ``error`` saying why, when the check
 * could not run; the image is released either way.
 */
export interface PoseAdherenceRecord {
  adheres?: boolean | null;
  close?: number;
  comparable?: number;
  distance?: number | null;
  error?: string | null;
  estimator?: PoseEstimatorRef | null;
  matched?: number;
  matches?: PoseAdherenceMatch[];
  mean_distance?: number | null;
  output_people?: number;
  target_people?: number;
  threshold?: number | null;
}
/**
 * What read the keypoints: argus-puppet's version and its two pinned models, as it reported them.
 */
export interface PoseEstimatorRef {
  detector?: ModelRef | null;
  package_version?: string | null;
  pose?: ModelRef | null;
  wire_version?: string | null;
}
/**
 * A model file pinned by content: the name the engine loads and its sha256.
 */
export interface ModelRef {
  name: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
}
/**
 * One drawn person and the person in the output holding their pose, if any (argus-puppet's ``AdherenceMatch``).
 */
export interface PoseAdherenceMatch {
  close?: boolean;
  distance?: number | null;
  mirrored?: boolean;
  mirrored_distance?: number | null;
  output?: number | null;
  target: number;
}
/**
 * What was asked for. ``final_prompt`` is the exact string ComfyUI receives.
 */
export interface RequestRecord {
  checkpoint?: ModelRef | null;
  engine?: "comfyui";
  engine_version?: string | null;
  expanded_prompt?: string | null;
  expansion?: Expansion | null;
  final_prompt: string;
  init_image?: InitImageRef | null;
  loras?: LoRARef[];
  mode: "sfw" | "nsfw";
  negative_prompt?: string;
  pose?: PoseRef | null;
  sampling?: SamplingParams | null;
  seed?: number | null;
  user_prompt: string;
  vae?: ModelRef | null;
  workflow?: string | null;
  workflow_sha256?: string | null;
}
/**
 * The identity of an image-to-image input, never its pixels: the caller keeps its own input.
 *
 * The hashes and size are of the image as darkroom judged it and sent it to ComfyUI: decoded, turned upright, made
 * RGB and re-encoded as a PNG with no metadata. ``source_sha256`` is of the bytes the caller sent.
 */
export interface InitImageRef {
  denoise: number;
  height: number;
  mask?: MaskRef | null;
  phash: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  /**
   * lowercase hex SHA256 digest
   */
  source_sha256: string;
  width: number;
}
/**
 * The identity of an inpainting mask, never its pixels. The mask selects the region of the input that is
 * repainted; it carries no imagery, so it is not scanned.
 *
 * ``sha256`` is of the mask as ComfyUI got it: turned upright, cut into black and white at 128 and re-encoded as a
 * 1-bit PNG with no metadata. ``source_sha256`` is of the bytes the caller sent.
 */
export interface MaskRef {
  masked_fraction: number;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  /**
   * lowercase hex SHA256 digest
   */
  source_sha256: string;
}
export interface LoRARef {
  name: string;
  /**
   * lowercase hex SHA256 digest
   */
  sha256: string;
  trigger_words?: string[];
  weight?: number;
}
/**
 * A pose input: where the pose came from, the skeleton, and what was drawn from it. Never a pixel.
 *
 * ``source`` is ``photo`` when darkroom took the pose from a photo it checked. ``sha256``, ``phash``, ``width`` and
 * ``height`` are then of the photo as darkroom judged it and sent it to argus-puppet (decoded, turned upright, made
 * RGB and re-encoded as a PNG with no metadata), ``source_sha256`` is of the bytes the caller sent, and ``people``
 * and ``estimator`` are what argus-puppet read from it.
 *
 * ``source`` is ``keypoints`` when the request gave the pose directly. There was no photo: ``sha256`` and ``phash``
 * are null, ``width`` and ``height`` are the frame the request stated, ``people`` are the request's keypoints,
 * ``estimator`` is null, and ``source_sha256`` is the image the caller says they came from, if it said (never seen
 * or verified by darkroom).
 *
 * Only the skeleton drawn from ``people`` reaches ComfyUI (``control``). For a photo, ``people``, ``estimator`` and
 * ``control`` are filled once it passed its scan and argus-puppet answered; on a record refused or failed before
 * that they are empty and null.
 */
export interface PoseRef {
  area?: [number, number, number, number] | null;
  body?: boolean;
  control?: ControlImageRef | null;
  controlnet: ModelRef;
  estimator?: PoseEstimatorRef | null;
  face?: boolean;
  fit?: string;
  hands?: boolean;
  height: number;
  layout?: string;
  people?: PosePerson[];
  phash?: string | null;
  primary_only?: boolean;
  sha256?: string | null;
  source?: "photo" | "keypoints";
  source_sha256?: string | null;
  strength: number;
  width: number;
}
/**
 * One person of the pose skeleton: argus-puppet's whole-body keypoints, never pixels.
 */
export interface PosePerson {
  /**
   * @minItems 133
   * @maxItems 133
   */
  keypoints: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number]
  ];
  primary?: boolean;
}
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
