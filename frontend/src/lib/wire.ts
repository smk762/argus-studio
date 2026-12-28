/**
 * Glue between the generated wire types (`src/lib/generated`) and the types the
 * app uses, plus compile-time checks that the two can't part ways unnoticed.
 *
 * Nothing here exists at runtime. `tsc` is the test: bumping a pin in
 * schema/pins.json fails typecheck on any line below the new schema breaks.
 */

import type {
  AttributeSource,
  BodyPoseLabels,
  ContentRating,
  EraxResult,
  ExportMode,
  FaceAge,
  FaceGender,
  FacePose,
  FaceRace,
  GarmentDetection,
  GuardConfig,
  GuardResult,
  ImageResult,
  NsfwResult,
  PersonDetection,
  PoseCheck,
  ScanSummary,
  SceneEnvironment,
  SetAge,
  TargetProfile,
} from "@/components/curator/types";
import type * as Cortex from "@/lib/generated/cortex";
import type * as Curator from "@/lib/generated/curator";
import type * as Darkroom from "@/lib/generated/darkroom";
import type * as Forge from "@/lib/generated/forge";
import type * as Proof from "@/lib/generated/proof";
import type { GenerationRecord } from "@/lib/darkroomApi";
import type { EvalReport, ReportSummary, RunEvalProgress } from "@/lib/proofApi";

/**
 * `T` with the fields `K` always present. A service's schema marks every field
 * with a default as optional, because Pydantic describes what it would accept,
 * but the services serialize all of them. Fields left out of `K` stay optional,
 * which is how this app keeps tolerating older servers.
 */
export type Filled<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

/**
 * `T` with only the fields `K` required. From curator 0.15 the schema marks a
 * field required wherever the server always sends it (argus-curator#129), so
 * the generated response models are all required. This app still reads older
 * curators, which leave newer fields out, so a response type built from one of
 * those models keeps required only what it relied on before (its old schema
 * required fields plus any it {@link Filled}), and the rest stay optional.
 */
export type Sparse<T, K extends keyof T = never> = Partial<Omit<T, K>> & Pick<T, K>;

/** A model as a current server sends it: every field present, all the way down. */
type Sent<T> = T extends object ? { [K in keyof T]-?: Sent<T[K]> } : T;

type Expect<T extends true> = T;
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * A hand-written type that is wider than its model must still take everything
 * the server sends, and must name the same fields, so a new one gets a decision.
 */
type Fits<Model, Hand> = [Sent<Model>] extends [Hand] ? Same<keyof Model, keyof Hand> : false;

/** An image scan, the only kind this app loads: `getScan` refuses one with a speech profile. */
type ImageScan = Omit<Curator.ScanSummary, "target_profile"> & { target_profile: Curator.TargetProfile };

/** Curator's two profiles field by field, which together must be cortex's one. */
type EitherProfile = {
  [K in keyof Cortex.TargetProfile]-?: NonNullable<(Curator.TargetProfile | Curator.SpeechTargetProfile)[K]> | Extract<Cortex.TargetProfile[K], null>;
};

export type WireChecks = [
  // Kept by hand because they tolerate more than the schema allows. See curator/types.ts.
  Expect<Fits<Curator.ImageResult, ImageResult>>,
  Expect<Fits<ImageScan, ScanSummary>>,
  Expect<Fits<Curator.GuardConfig, GuardConfig>>,
  Expect<Fits<Curator.GuardResult, GuardResult>>,
  Expect<Fits<Curator.NsfwResult, NsfwResult>>,
  Expect<Fits<Curator.EraxResult, EraxResult>>,
  Expect<Fits<Curator.SetAge, SetAge>>,
  Expect<Fits<Curator.PersonDetection, PersonDetection>>,
  Expect<Fits<Curator.GarmentDetection, GarmentDetection>>,
  // Built from nothing but aliases, so an Omit would only restate them.
  Expect<Fits<Proof.EvalReport, EvalReport>>,
  // n_refined is optional by hand: older proofs omit it (#230).
  Expect<Fits<Proof.ReportSummary, ReportSummary>>,
  Expect<Same<RunEvalProgress, Proof.RunStreamFrame>>,

  // Every nested block is rebuilt with its Filled fields, so each is checked, not only the record.
  Expect<Fits<Darkroom.GenerationRecord, GenerationRecord>>,
  Expect<Fits<Darkroom.RequestRecord, GenerationRecord["request"]>>,
  Expect<Fits<Darkroom.GuardRecord, GenerationRecord["guard"]>>,
  Expect<Fits<Darkroom.Cell, GenerationRecord["guard"]["preflight"][string]>>,
  Expect<Fits<Darkroom.ScanCells, GenerationRecord["guard"]["scans"][string]>>,

  // The suite's TargetProfile is cortex's. Curator (0.19+) splits it by modality
  // into an image and a speech profile; this app's is the image one. Forge
  // (after 0.3.0) carries cortex's whole profile, both modalities.
  Expect<Same<TargetProfile, Required<Curator.TargetProfile>>>,
  Expect<Same<EitherProfile, Required<Cortex.TargetProfile>>>,
  Expect<Same<Required<Forge.TargetProfile>, Required<Cortex.TargetProfile>>>,

  // Unions that drive runtime constants, so they stay declared next to those.
  Expect<Same<FacePose, NonNullable<Curator.FaceDetection["pose"]>>>,
  Expect<Same<FaceRace, NonNullable<Curator.FaceAttributes["race"]>>>,
  Expect<Same<FaceGender, NonNullable<Curator.FaceAttributes["gender"]>>>,
  Expect<Same<FaceAge, NonNullable<Curator.FaceAttributes["age"]>>>,
  Expect<Same<AttributeSource, NonNullable<Curator.FaceAttributes["age_source"]>>>,
  Expect<Same<SceneEnvironment, Curator.SceneTags["environment"]>>,
  Expect<Same<ContentRating, NonNullable<Curator.ImageResult["content_rating"]>>>,
  Expect<Same<ExportMode, NonNullable<Curator.ExportRequest["mode"]>>>,
  Expect<Same<PoseCheck, NonNullable<Curator.ImageResult["pose_check"]>>>,
  Expect<Same<BodyPoseLabels, Curator.BodyPoseLabels>>,
];
