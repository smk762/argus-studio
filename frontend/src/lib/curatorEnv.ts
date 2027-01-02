/**
 * Named accessors over the per-request {@link runtimeConfig}.
 *
 * These are **functions**, not consts, because the config is resolved at
 * request time rather than baked into the bundle (see lib/runtimeConfig.ts and
 * argus-studio#56). A module-scope const would capture whatever was known when
 * the module first evaluated, which on the client is before the layout has
 * injected the real values.
 *
 * Curator SPA modes:
 *   demo (default) — read-only bundled sample scan; no backend required. Ideal
 *                    for the public GitHub demo.
 *   live           — real scans/exports against the curator URL using folder
 *                    paths on the curator host (e.g. Docker volumes).
 *
 * /forge and /proof follow the curator mode unless `ARGUS_FORGE_UI_MODE` /
 * `ARGUS_PROOF_UI_MODE` is set (#59), so a public demo can keep curator on its
 * sample while those pages call read-only servers. Gate a page on its own
 * stage's mode ({@link forgeLive}, {@link proofLive}), never on {@link isLive}
 * for another service.
 */

import { runtimeConfig, type CuratorUiMode } from "@/lib/runtimeConfig";

export type { CuratorUiMode };

/** Which curator SPA mode this deployment runs in. */
export function curatorUiMode(): CuratorUiMode {
  return runtimeConfig().curatorUiMode;
}

/** True when the curator SPA should talk to real backends instead of the sample. */
export function isLive(): boolean {
  return curatorUiMode() === "live";
}

/** True when /forge should call argus-forge rather than render its demo (`ARGUS_FORGE_UI_MODE`, else the curator mode). */
export function forgeLive(): boolean {
  return runtimeConfig().forgeUiMode === "live";
}

/** True when /proof should call argus-proof rather than show its sample (`ARGUS_PROOF_UI_MODE`, else the curator mode). */
export function proofLive(): boolean {
  return runtimeConfig().proofUiMode === "live";
}

/** True when this deployment offers what's held back from normal use. */
export function devMode(): boolean {
  return runtimeConfig().devMode;
}

/** URL the browser uses to reach the argus-curator API. */
export function curatorUrl(): string {
  return runtimeConfig().curatorUrl;
}

/** URL the browser uses to reach the argus-lens API. */
export function lensUrl(): string {
  return runtimeConfig().lensUrl;
}

/**
 * Where the browser sends a write (any method but GET) to a service that takes
 * a service token: the studio's own server, which adds the token
 * (lib/serviceProxy.ts, ADR 0016). Reads still use {@link lensUrl} and friends,
 * curator's thumbnails excepted ({@link curatorImageUrl}).
 */
export const WRITE_PROXY_PREFIX = "/api/svc";

/** Base for argus-lens writes, through the studio server. */
export function lensWriteUrl(): string {
  return `${WRITE_PROXY_PREFIX}/lens`;
}

/** Base for argus-curator writes, through the studio server. */
export function curatorWriteUrl(): string {
  return `${WRITE_PROXY_PREFIX}/curator`;
}

/**
 * Base for argus-curator's thumbnails, through the studio server: curator takes
 * its token on an image read too, and an `<img>` can't send one (ADR 0021).
 */
export function curatorImageUrl(): string {
  return `${WRITE_PROXY_PREFIX}/curator`;
}

/** Base for argus-forge writes, through the studio server. */
export function forgeWriteUrl(): string {
  return `${WRITE_PROXY_PREFIX}/forge`;
}

/** Base for argus-proof writes, through the studio server. */
export function proofWriteUrl(): string {
  return `${WRITE_PROXY_PREFIX}/proof`;
}

/** URL the browser uses to reach the argus-quarry API (provenance gallery). */
export function quarryUrl(): string {
  return runtimeConfig().quarryUrl;
}

/** URL the browser uses to reach the argus-forge API (training-config bridge). */
export function forgeUrl(): string {
  return runtimeConfig().forgeUrl;
}

/** URL the browser uses to reach the argus-proof API (post-training eval). */
export function proofUrl(): string {
  return runtimeConfig().proofUrl;
}

/** URL the browser uses to reach the argus-atlas API (georeferenced map bakes). */
export function atlasUrl(): string {
  return runtimeConfig().atlasUrl;
}

/** URL the browser uses to reach the argus-darkroom API (guarded generation). */
export function darkroomUrl(): string {
  return runtimeConfig().darkroomUrl;
}

/** Link to the standalone argus-lightbox UI, or empty when none is configured. */
export function lightboxUrl(): string {
  return runtimeConfig().lightboxUrl;
}

/** Link to the standalone argus-cull UI, or empty when none is configured. */
export function cullUrl(): string {
  return runtimeConfig().cullUrl;
}

/** Link to the standalone argus-safelight UI, or empty when none is configured. */
export function safelightUrl(): string {
  return runtimeConfig().safelightUrl;
}

/** Scan input directory as seen by argus-curator (container path under Docker). */
export function localSourcePath(): string {
  return runtimeConfig().curatorSourcePath;
}

/** Export target directory on the curator host. */
export function localOutputPath(): string {
  return runtimeConfig().curatorOutputPath;
}

/** Link to argus-sightline (point clouds to survey deliverables), or empty when none is configured. */
export function sightlineUrl(): string {
  return runtimeConfig().sightlineUrl;
}

/** Link to argus-mask's viewer (the talking face), or empty when none is configured. */
export function maskUrl(): string {
  return runtimeConfig().maskUrl;
}

/** Link to argus-assay (argus-mint's review UI), or "" for no link. */
export function assayUrl(): string {
  return runtimeConfig().assayUrl;
}

/** Link to argus-puppet's demo UI (body pose), or "" for no link. Studio does not call puppet itself. */
export function puppetUiUrl(): string {
  return runtimeConfig().puppetUiUrl;
}
