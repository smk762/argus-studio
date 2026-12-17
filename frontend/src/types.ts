export interface CaptionResult {
  final_caption: string;
  caption_variants: Record<string, string>;
  selected_category: string;
  removed_phrases: string[];
  compaction_notes: string[];
  raw_tags: string;
  raw_prose: string;
  backend_name: string;
  metadata: Record<string, unknown>;
}

export interface CaptionRequest {
  image_url: string;
  /** Caption backend for this request (lens#107); omitted = the server default. Not `target_backend`. */
  backend?: string;
  target_style?: string;
  target_category?: string;
  target_backend?: string;
  prose_enrichment?: boolean;
  /** Named tag↔prose balance stop (e.g. "balanced"). Ignored when prose_bias is set. */
  hybrid_preset?: string;
  /** Continuous tag↔prose balance, 0.0 = pure tags .. 1.0 = full prose. Overrides hybrid_preset. */
  prose_bias?: number;
}

export interface CaptionFolderRequest {
  folder: string;
  /** Caption backend for this request (lens#107); omitted = the server default. Not `target_backend`. */
  backend?: string;
  recursive?: boolean;
  write_sidecar?: boolean;
  /**
   * Also write <image>.xmp sidecars (dc:subject/dc:description) for
   * Lightroom/digiKam/Immich. An existing sidecar is merged (only those two
   * properties replaced) unless xmp_overwrite is set (lens ≥ 0.7).
   */
  write_xmp?: boolean;
  /** Discard an existing .xmp sidecar instead of merging into it. */
  xmp_overwrite?: boolean;
  trigger_word?: string;
  target_style?: string;
  target_category?: string;
  target_backend?: string;
  checkpoint?: string | null;
  prose_enrichment?: boolean;
  /** Named tag↔prose balance stop (e.g. "balanced"). Ignored when prose_bias is set. */
  hybrid_preset?: string;
  /** Continuous tag↔prose balance, 0.0 = pure tags .. 1.0 = full prose. Overrides hybrid_preset. */
  prose_bias?: number;
  /** Add `metadata.buckets` to each row, for facets over the results (lens ≥ 0.11; older lens ignores it). */
  include_buckets?: boolean;
}

/**
 * Lens's category buckets for one caption: each tag and prose fragment filed
 * under the caption category it describes (`unclassified` when none claims it).
 */
export interface CaptionBuckets {
  tags?: Record<string, string[]>;
  prose?: Record<string, string[]>;
}

/** Per-image row returned by /caption/folder and /caption/manifest. */
export interface BatchCaptionRow {
  rel_path: string;
  final_caption: string;
  /** Where the .xmp sidecar was written, when write_xmp wrote one (lens ≥ 0.7). */
  xmp_path?: string;
  /** Present when the request set `include_buckets` (lens ≥ 0.11), and on upload rows. */
  metadata?: { buckets?: CaptionBuckets };
}

export interface BatchCaptionError {
  rel_path: string;
  error: string;
}

/** An Immich asset a write-back left alone, and why (lens 0.19+). */
export interface BatchCaptionSkip {
  rel_path: string;
  reason: string;
}

/** Response shape shared by /caption/folder and /caption/manifest. */
export interface BatchCaptionResult {
  total: number;
  captioned: number;
  failed: number;
  /** Sidecars written (lens ≥ 0.7). */
  xmp_written?: number;
  /** Assets an Immich write-back left alone (lens 0.19+); absent elsewhere. */
  skipped?: number;
  results: BatchCaptionRow[];
  errors: BatchCaptionError[];
  /** The assets counted in `skipped`, with lens's reason for each. */
  skips?: BatchCaptionSkip[];
}

export const TARGET_BACKENDS = [
  { value: "sdxl", label: "SDXL", tokens: 60 },
  { value: "sd15", label: "SD 1.5", tokens: 60 },
  { value: "flux", label: "Flux", tokens: 200 },
  { value: "sd3", label: "SD3", tokens: 200 },
  { value: "kolors", label: "Kolors", tokens: 200 },
  { value: "pixart", label: "PixArt", tokens: 200 },
  { value: "playground", label: "Playground", tokens: 60 },
] as const;

export const TARGET_STYLES = ["photo", "anime"] as const;

export const TARGET_CATEGORIES = [
  { value: "identity", label: "Identity" },
  { value: "wardrobe", label: "Wardrobe" },
  { value: "pose_composition", label: "Pose / Composition" },
  { value: "setting", label: "Setting" },
  { value: "lighting", label: "Lighting" },
  { value: "action", label: "Action" },
] as const;

export type TargetCategory = (typeof TARGET_CATEGORIES)[number]["value"];
