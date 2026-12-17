/**
 * Immich write-back modes and progress lines (argus-lens 0.19, lens ADR 0021;
 * argus-studio#356).
 *
 * Lens marks every description it writes with the Immich tag `argus-lens`, and
 * a write-back touches only what its mode allows:
 * - `missing`: assets with no description;
 * - `refresh` (lens's default): those, and assets whose description lens wrote;
 * - `overwrite`: every asset, a person's description included.
 *
 * An asset a mode leaves alone comes back as a progress line with `skipped`
 * (the reason) and no caption, and the final line counts them. Descriptions
 * written by lens 0.18 or earlier carry no tag, so only `overwrite` replaces
 * them.
 */

export type ImmichWriteBackMode = "missing" | "refresh" | "overwrite";

/** Lens's own default, so a request that leaves the choice alone means what lens means. */
export const DEFAULT_WRITE_BACK_MODE: ImmichWriteBackMode = "refresh";

/** Read after "Write to" on the Immich tab. */
export const WRITE_BACK_MODES: readonly { value: ImmichWriteBackMode; label: string }[] = [
  { value: "refresh", label: "empty descriptions and ones lens wrote" },
  { value: "missing", label: "only assets with no description" },
  { value: "overwrite", label: "every asset, a person's description too" },
];

/** Whether a run in this mode can destroy text a person wrote, so it needs the user's yes first. */
export function replacesPeoplesText(writeBack: boolean, mode: ImmichWriteBackMode): boolean {
  return writeBack && mode === "overwrite";
}

/** The question asked before an `overwrite` run. */
export function overwriteQuestion(album: string): string {
  return (
    `Replace the description of every asset in ${album}, including descriptions a person wrote? ` +
    "Immich keeps no copy of the old text."
  );
}

/** One progress line of `POST /immich/caption/stream`, as lens sends it. */
export interface ImmichProgressLine {
  name: string;
  final_caption?: string;
  error?: string;
  skipped?: string;
}

export type ImmichOutcome =
  | { kind: "captioned"; caption: string }
  | { kind: "skipped"; reason: string }
  | { kind: "failed"; error: string; caption?: string };

/**
 * What one line means. A skip is neither a failure nor a blank caption. A
 * write-back that failed after captioning keeps both its caption and its error
 * (lens sends both: Immich may already hold part of the write).
 */
export function immichOutcome(line: ImmichProgressLine): ImmichOutcome {
  if (line.error) return line.final_caption ? { kind: "failed", error: line.error, caption: line.final_caption } : { kind: "failed", error: line.error };
  if (typeof line.skipped === "string") return { kind: "skipped", reason: line.skipped || "left alone by the write-back mode" };
  return { kind: "captioned", caption: line.final_caption ?? "" };
}

/**
 * The Immich tab's category choice that sends none, so lens picks: from lens
 * 0.19.1 (lens ADR 0024) that is `training_prose`, a sentence or two a person
 * reads as the description, not the `identity` tag list the other endpoints
 * default to. An older lens falls back to its own default.
 */
export const LENS_DEFAULT_CATEGORY = "";

/** The Immich tab's category options: lens's default first, then the page's own. */
export function immichCategoryOptions(categories: readonly { value: string; label: string }[]): { value: string; label: string }[] {
  return [{ value: LENS_DEFAULT_CATEGORY, label: "Description: sentences (lens's default)" }, ...categories];
}

/** The request field for the Immich tab's category: nothing for lens's default. */
export function immichCategoryField(category: string): { target_category?: string } {
  return category === LENS_DEFAULT_CATEGORY ? {} : { target_category: category };
}
