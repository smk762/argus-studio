"use client";

import { useEffect, useRef, useState } from "react";
import type { BatchCaptionResult, BatchCaptionRow, BatchCaptionSkip, CaptionResult, CaptionRequest } from "@/types";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ApiVersionBadge } from "@/components/ApiVersionBadge";
import { TARGET_BACKENDS, TARGET_STYLES, TARGET_CATEGORIES } from "@/types";
import { ImagePreview } from "@/components/ImagePreview";
import { CaptionVariants } from "@/components/CaptionVariants";
import { RawOutputs } from "@/components/RawOutputs";
import { AutoRemoved } from "@/components/AutoRemoved";
import { CaptionExplain } from "@/components/CaptionExplain";
import { SubjectCount } from "@/components/SubjectCount";
import { RefinementRecord } from "@/components/RefinementRecord";
import { ExportButtons } from "@/components/ExportButtons";
import { ParamInfo } from "@/components/ParamInfo";
import { BatchCaptionResults } from "@/components/BatchCaptionResults";
import { FolderPicker } from "@/components/curator/FolderPicker";
import { DropZone } from "@/components/DropZone";
import { StageHandoff } from "@/components/StageHandoff";
import { useDeepLink } from "@/lib/deepLink";
import {
  HybridBalance,
  hybridRequestFields,
  FALLBACK_HYBRID_PRESETS,
  FALLBACK_DEFAULT_PRESET,
  type HybridBalanceValue,
} from "@/components/HybridBalance";
import {
  backendsLabel,
  captionFilesStream,
  captionFolder,
  captionManifestStream,
  captionUrl,
  categoryOptions,
  backendField,
  getLensBackends,
  getLensHealth,
  getLensProfiles,
  immichCaptionStream,
  listImmichAlbums,
  listLensFolders,
  type ImmichAlbum,
  type LensBackendInfo,
} from "@/lib/lensApi";
import { LensBackends } from "@/components/LensBackends";
import { finalChoice } from "@/lib/captionFinal";
import { CaptionRuns } from "@/lib/captionRun";
import { bucketsOf } from "@/lib/captionFacets";
import { sizedForBackend, tokenBudget, tokenBudgetsOf } from "@/lib/captionTokens";
import { STATIC_DEMO } from "@/lib/staticDemo";
import { RECORDED_CAPTION, RECORDED_CAPTION_IMAGE } from "@/lib/lensSample";
import { DemoBadge, RecordedDemoNote } from "@/components/DemoChrome";
import { ExternalLink } from "@/components/ExternalLink";
import { MadeWith } from "@/components/MadeWith";
import { lensCaptionCommand } from "@/lib/madeWith";
import { askConfirm } from "@/lib/confirmed";
import {
  DEFAULT_WRITE_BACK_MODE,
  LENS_DEFAULT_CATEGORY,
  WRITE_BACK_MODES,
  immichCategoryField,
  immichCategoryOptions,
  immichOutcome,
  overwriteQuestion,
  replacesPeoplesText,
  type ImmichWriteBackMode,
} from "@/lib/immichWriteBack";

type InputMode = "url" | "upload" | "folder" | "immich" | "manifest";

const MODE_LABELS: Record<InputMode, string> = {
  url: "Single URL",
  upload: "Upload",
  folder: "Local folder",
  immich: "Immich",
  manifest: "Curate manifest",
};

const isImageFile = (f: File) => f.type.startsWith("image/");
const isManifestFile = (f: File) => /\.jsonl?$/i.test(f.name);

export default function Home() {
  const [mode, setMode] = useState<InputMode>("url");
  const [imageUrl, setImageUrl] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [recursive, setRecursive] = useState(false);
  const [writeSidecar, setWriteSidecar] = useState(true);
  const [writeXmp, setWriteXmp] = useState(false);
  // Lens ≥ 0.7 merges into an existing .xmp by default; this discards it instead.
  const [xmpOverwrite, setXmpOverwrite] = useState(false);
  // Server path of the curator export root, for manifest 2.0 rows after a move export.
  const [manifestExportRoot, setManifestExportRoot] = useState("");
  const [manifestFile, setManifestFile] = useState<File | null>(null);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [immichAlbums, setImmichAlbums] = useState<ImmichAlbum[] | null>(null);
  const [immichError, setImmichError] = useState<string | null>(null);
  const [albumId, setAlbumId] = useState("");
  const [writeBack, setWriteBack] = useState(true);
  const [writeBackMode, setWriteBackMode] = useState<ImmichWriteBackMode>(DEFAULT_WRITE_BACK_MODE);
  const [targetBackend, setTargetBackend] = useState("sdxl");
  const [targetStyle, setTargetStyle] = useState("photo");
  const [targetCategory, setTargetCategory] = useState("identity");
  // The Immich tab's own: a description defaults to lens's sentences (lens 0.19.1), not a tag list.
  const [immichCategory, setImmichCategory] = useState(LENS_DEFAULT_CATEGORY);
  // Lens's own category list once /profiles answers; the static list until then
  // (and in demo mode). An unknown category captions to an empty string (#102).
  const [categories, setCategories] = useState(() => categoryOptions(undefined, TARGET_CATEGORIES));
  // Lens's token budgets once /profiles answers; `tokenBudget` falls back until then.
  const [tokenBudgets, setTokenBudgets] = useState<Record<string, number>>({});
  const [proseEnrichment, setProseEnrichment] = useState(true);
  const [hybridPresets, setHybridPresets] = useState<Record<string, number>>(FALLBACK_HYBRID_PRESETS);
  const [hybrid, setHybrid] = useState<HybridBalanceValue>({
    preset: FALLBACK_DEFAULT_PRESET,
    proseBias: null,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The static demo opens on the one recorded caption instead of an empty form.
  const [result, setResult] = useState<CaptionResult | null>(STATIC_DEMO ? RECORDED_CAPTION : null);
  // What `result` was sized for. The dropdown can move on after the run, and
  // the result doesn't say.
  const [resultBackend, setResultBackend] = useState("sdxl");
  // A variant chosen as final, on this page only (see lib/captionFinal.ts).
  const [finalVariant, setFinalVariant] = useState<string | null>(null);
  const [batchResult, setBatchResult] = useState<BatchCaptionResult | null>(null);
  const [batchSource, setBatchSource] = useState("");
  // The host folder the last batch wrote .txt sidecars into, or null when the
  // last batch has nothing forge could read (a manifest/upload/Immich run, or a
  // folder run with sidecars off). Drives the hand-off to /forge (#67); kept
  // separate from `batchSource`, which is a human label and set by every mode.
  const [captionedFolder, setCaptionedFolder] = useState<string | null>(null);
  const [analyzedUrl, setAnalyzedUrl] = useState("");
  // Remembers the last single-image caption so it can be re-run with a new balance.
  const [lastSingle, setLastSingle] = useState<
    { kind: "url"; url: string } | { kind: "upload"; file: File } | null
  >(null);
  const [lensVersion, setLensVersion] = useState<string | null>(null);
  // The bare /health version, for the "Made with" line (lensVersion also carries the backend count).
  const [lensRelease, setLensRelease] = useState<string | null>(null);
  // What /backends reported (#69); null until it answers, and in the static demo.
  const [backendInfo, setBackendInfo] = useState<LensBackendInfo | null>(null);
  // The caption backend picked for requests; "" = the server default. Not targetBackend,
  // which sizes captions for the model being trained.
  const [captionBackend, setCaptionBackend] = useState("");
  // The live blob URL for an uploaded preview (revoked before it's replaced).
  const objectUrlRef = useRef<string | null>(null);
  // True once the user picks a preset/slider, so a late /profiles response
  // doesn't reset their choice to the server default.
  const hybridTouched = useRef(false);
  const onHybridChange = (value: HybridBalanceValue) => {
    hybridTouched.current = true;
    setHybrid(value);
  };

  useEffect(() => () => {
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
  }, []);

  // Deep link from a finished curator export that was not captioned (#67):
  // /?folder=<dir>&category=<target_category>. Only prefills — nothing runs
  // until the visitor presses Caption folder, since a batch write into someone
  // else's export should not be one click away from a pasted URL.
  useDeepLink((params) => {
    const folder = params.get("folder");
    // The static demo has no lens to caption a folder with; keep the recorded run.
    if (!folder || STATIC_DEMO) return;
    setFolderPath(folder);
    setMode("folder");
    // The curator hands off a lens-valid value (its LENS_CATEGORY map bridges
    // the two taxonomies); still validate, because a hand-edited URL could carry
    // anything and the value is echoed straight into the caption request.
    const category = params.get("category");
    if (category && TARGET_CATEGORIES.some((c) => c.value === category)) setTargetCategory(category);
  });

  useEffect(() => {
    if (STATIC_DEMO) return; // no lens to ask; the header shows a Recorded pill
    let cancelled = false;
    (async () => {
      try {
        // Version from /health (newer lens), backend readiness from /backends;
        // tolerate either being missing so older servers still show status.
        // getLensHealth also primes the memo lens's write fetchers gate on (#105).
        const [healthResp, backendsResp] = await Promise.allSettled([getLensHealth(), getLensBackends()]);
        let version = "";
        if (healthResp.status === "fulfilled" && healthResp.value.version) {
          version = `v${healthResp.value.version}`;
          if (!cancelled) setLensRelease(healthResp.value.version);
        }
        let label = "";
        if (backendsResp.status === "fulfilled") {
          label = backendsLabel(backendsResp.value.backends) || "connected";
          if (!cancelled) setBackendInfo(backendsResp.value);
        }
        // Empty string = unreachable (renders the red banner).
        if (!cancelled) setLensVersion([version, label].filter(Boolean).join(" · "));
      } catch {
        if (!cancelled) setLensVersion("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch the hybrid tag↔prose presets; fall back to the hardcoded set on failure.
  useEffect(() => {
    if (STATIC_DEMO) return; // keep the hardcoded fallback presets
    let cancelled = false;
    getLensProfiles()
      .then((profiles) => {
        if (cancelled) return;
        if (profiles.target_categories?.length) {
          const opts = categoryOptions(profiles.target_categories, TARGET_CATEGORIES);
          setCategories(opts);
          // A category this lens doesn't know would caption to an empty string.
          setTargetCategory((cur) => (opts.some((o) => o.value === cur) ? cur : opts[0].value));
        }
        setTokenBudgets(tokenBudgetsOf(profiles.token_budgets));
        const presets = profiles.hybrid_presets;
        if (presets && Object.keys(presets).length > 0) {
          setHybridPresets(presets);
          const def = profiles.default_hybrid_preset;
          // Don't clobber a selection the user already made while this was loading.
          if (def && def in presets && !hybridTouched.current) setHybrid({ preset: def, proseBias: null });
        }
      })
      .catch(() => {
        /* keep the hardcoded fallback presets */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /** A new caption replaces the text a final choice pointed at, so the choice goes too. */
  const showResult = (data: CaptionResult, backend: string) => {
    setResult(data);
    setResultBackend(sizedForBackend(data, backend));
    setFinalVariant(null);
  };

  // The tab on screen now, and the newest run in any mode, for a run that
  // finishes after the user moved on: its result, error and hand-off must not
  // land in another tab, nor its reset in a newer run.
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const runs = useRef(new CaptionRuns<InputMode>());
  const resetRun = () => {
    setLoading(false);
    setProgress(null);
  };

  const runUrl = async (url: string) => {
    if (!url) return;
    const run = runs.current.begin(modeRef.current);
    setLoading(true);
    setProgress(null);
    setError(null);

    try {
      const body: CaptionRequest = {
        image_url: url,
        target_style: targetStyle,
        target_category: targetCategory,
        target_backend: targetBackend,
        prose_enrichment: proseEnrichment,
        ...hybridRequestFields(hybrid),
        ...backendField(captionBackend, backendInfo),
      };

      const data = await captionUrl(body);
      if (!run.shows(modeRef.current)) return;
      showResult(data, targetBackend);
      setAnalyzedUrl(url);
      setLastSingle({ kind: "url", url });
    } catch (err) {
      if (!run.shows(modeRef.current)) return;
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      run.finish(resetRun);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    void runUrl(imageUrl.trim());
  };

  const runFolder = async () => {
    // Snapshot the path for this run: the input stays editable while captioning
    // streams, so reading state again after the await could label the results
    // (and the /forge hand-off) with a folder the user has since typed over.
    const folder = folderPath.trim();
    if (!folder) return;
    // The sidecar toggle stays interactive too: the request and the hand-off
    // below must agree on what this run wrote.
    const sidecars = writeSidecar;
    setLoading(true);
    setProgress(null);
    setError(null);
    setBatchResult(null);
    setCaptionedFolder(null);
    const run = runs.current.begin("folder");
    try {
      const data = await captionFolder({
        folder,
        recursive,
        write_sidecar: sidecars,
        write_xmp: writeXmp,
        xmp_overwrite: writeXmp && xmpOverwrite,
        target_style: targetStyle,
        target_category: targetCategory,
        target_backend: targetBackend,
        prose_enrichment: proseEnrichment,
        include_buckets: true,
        ...hybridRequestFields(hybrid),
        ...backendField(captionBackend, backendInfo),
      });
      // The sidecars are written either way; only what this page shows is skipped.
      if (!run.shows(modeRef.current)) return;
      setBatchResult(data);
      setBatchSource(folder);
      // Sidecars are what forge sizes a dataset from: without them the folder
      // has images and no captions, and the next stage has nothing to read.
      if (sidecars && data.captioned > 0) setCaptionedFolder(folder);
    } catch (err) {
      // Like a result, a stale run's failure must not land in another tab.
      if (!run.shows(modeRef.current)) return;
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      run.finish(resetRun);
    }
  };

  const runManifest = async () => {
    if (!manifestFile) return;
    setLoading(true);
    setProgress(null);
    setError(null);
    setResult(null);
    setBatchResult(null);
    setCaptionedFolder(null);
    setBatchSource(manifestFile.name);
    const run = runs.current.begin("manifest");

    const rows: BatchCaptionRow[] = [];
    const errors: { rel_path: string; error: string }[] = [];
    try {
      const manifestText = await manifestFile.text();
      // Seed a total from the manifest line count so the bar renders before the
      // first row lands; the server's authoritative total overrides it below.
      const total = manifestText.split("\n").filter((l) => l.trim()).length;
      if (run.shows(modeRef.current)) setProgress({ done: 0, total });

      const summary = await captionManifestStream(
        manifestText,
        (p) => {
          if (p.error) errors.push({ rel_path: p.rel_path, error: p.error });
          else rows.push({ rel_path: p.rel_path, final_caption: p.final_caption ?? "", metadata: p.metadata });
          // The rows keep streaming (and the sidecars keep being written); only
          // what another tab would show is skipped.
          if (!run.shows(modeRef.current)) return;
          setProgress({ done: p.done, total: p.total });
          // Publish a growing snapshot so captions stream into the results table.
          setBatchResult({
            total: p.total,
            captioned: rows.length,
            failed: errors.length,
            results: [...rows],
            errors: [...errors],
          });
        },
        {
          write_sidecar: writeSidecar,
          write_xmp: writeXmp,
          xmp_overwrite: writeXmp && xmpOverwrite,
          export_root: manifestExportRoot,
          include_buckets: true,
          ...backendField(captionBackend, backendInfo),
        },
      );
      if (!run.shows(modeRef.current)) return;
      setBatchResult({ ...summary, results: rows, errors });
    } catch (err) {
      if (!run.shows(modeRef.current)) return;
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      run.finish(resetRun);
    }
  };

  const runUpload = async (files: File[] = uploadFiles) => {
    if (files.length === 0) return;
    // Like the other runs: a result or error lands only in the tab the run started in (recaptionLast reuses this).
    const run = runs.current.begin(modeRef.current);
    setLoading(true);
    setError(null);
    setResult(null);
    setBatchResult(null);
    setCaptionedFolder(null);
    setProgress({ done: 0, total: files.length });
    try {
      const { rows, errors } = await captionFilesStream(
        files,
        {
          target_style: targetStyle,
          target_category: targetCategory,
          target_backend: targetBackend,
          ...hybridRequestFields(hybrid),
          ...backendField(captionBackend, backendInfo),
        },
        (_row, done) => {
          if (run.shows(modeRef.current)) setProgress({ done, total: files.length });
        },
      );
      if (!run.shows(modeRef.current)) return;
      if (rows.length === 0 && errors.length > 0) {
        setError(errors.length === 1 ? errors[0].error : `${errors.length} images failed: ${errors[0].error}`);
      } else if (rows.length === 1 && files.length === 1) {
        // Single upload: show the full variant/raw-output breakdown like URL mode.
        showResult(rows[0], targetBackend);
        // Revoke the previous blob URL before minting a new one — re-captioning
        // the same upload would otherwise leak one per run.
        if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = URL.createObjectURL(files[0]);
        setAnalyzedUrl(objectUrlRef.current);
        setLastSingle({ kind: "upload", file: files[0] });
      } else {
        const skipped = files.length - rows.length - errors.length;
        setBatchResult({
          total: files.length,
          captioned: rows.length,
          failed: skipped + errors.length,
          results: rows.map((r) => ({
            rel_path: r.name,
            final_caption: r.final_caption,
            metadata: { buckets: bucketsOf(r.metadata) },
          })),
          errors: [
            ...errors.map((e) => ({ rel_path: e.name, error: e.error })),
            ...(skipped > 0
              ? [{ rel_path: "(skipped)", error: `${skipped} file(s) could not be decoded as images` }]
              : []),
          ],
        });
        setBatchSource(`${files.length} uploaded file(s)`);
      }
    } catch (err) {
      if (!run.shows(modeRef.current)) return;
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      run.finish(resetRun);
    }
  };

  const runImmich = async () => {
    if (!albumId) return;
    const album = immichAlbums?.find((a) => a.id === albumId);
    // Replacing a person's descriptions takes the user's yes first (#356, ADR 0004).
    const confirmed = replacesPeoplesText(writeBack, writeBackMode)
      ? askConfirm(overwriteQuestion(album ? `"${album.name}"` : "this album"))
      : undefined;
    if (confirmed === null) return;
    setLoading(true);
    setError(null);
    setBatchResult(null);
    setCaptionedFolder(null);
    setProgress(null);
    const run = runs.current.begin("immich");
    const rows: BatchCaptionRow[] = [];
    const errors: { rel_path: string; error: string }[] = [];
    const skips: BatchCaptionSkip[] = [];
    try {
      const summary = await immichCaptionStream(
        {
          album_id: albumId,
          target_style: targetStyle,
          ...immichCategoryField(immichCategory),
          target_backend: targetBackend,
          prose_enrichment: proseEnrichment,
          write_back: writeBack,
          ...(writeBack ? { write_back_mode: writeBackMode } : {}),
          ...hybridRequestFields(hybrid),
          ...backendField(captionBackend, backendInfo),
        },
        (p) => {
          const outcome = immichOutcome(p);
          if (outcome.kind === "skipped") skips.push({ rel_path: p.name, reason: outcome.reason });
          else if (outcome.kind === "failed") {
            errors.push({ rel_path: p.name, error: outcome.error });
            // A write-back that failed after captioning: the caption was made.
            if (outcome.caption) rows.push({ rel_path: p.name, final_caption: outcome.caption });
          } else rows.push({ rel_path: p.name, final_caption: outcome.caption });
          if (run.shows(modeRef.current)) setProgress({ done: p.done, total: p.total });
        },
        undefined,
        confirmed,
      );
      if (!run.shows(modeRef.current)) return;
      setBatchResult({ ...summary, results: rows, errors, skips });
      setBatchSource(album ? `Immich · ${album.name}` : "Immich album");
    } catch (err) {
      if (!run.shows(modeRef.current)) return;
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      run.finish(resetRun);
    }
  };

  /** Re-run the last single-image caption with the current tag↔prose balance. */
  const recaptionLast = () => {
    if (!lastSingle || loading) return;
    if (lastSingle.kind === "url") void runUrl(lastSingle.url);
    else void runUpload([lastSingle.file]);
  };

  // Load the album list when the Immich tab is first opened.
  useEffect(() => {
    if (mode !== "immich" || immichAlbums !== null) return;
    let cancelled = false;
    listImmichAlbums()
      .then((albums) => {
        if (cancelled) return;
        setImmichError(null);
        setImmichAlbums(albums);
        if (albums.length > 0) setAlbumId((cur) => cur || albums[0].id);
      })
      .catch((err) => {
        if (!cancelled) setImmichError(err instanceof Error ? err.message : "Failed to reach Immich");
      });
    return () => {
      cancelled = true;
    };
  }, [mode, immichAlbums]);

  /** Route files dropped anywhere on the page: manifests to the manifest tab, images to Upload. */
  const handlePageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    const manifest = files.find(isManifestFile);
    if (manifest) {
      setManifestFile(manifest);
      setMode("manifest");
      return;
    }
    const images = files.filter(isImageFile);
    if (images.length > 0) {
      setUploadFiles((cur) => [...cur, ...images]);
      setMode("upload");
    }
  };

  return (
    <div
      className="flex flex-col min-h-screen"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handlePageDrop}
    >
      <SiteHeader
        active="/"
        logo={{ letter: "A" }}
        title="Argus Lens"
        subtitle="Structured image captioning for training & generation"
        badge={STATIC_DEMO ? <DemoBadge state="recorded" /> : <ApiVersionBadge label="argus-lens" version={lensVersion} />}
      />

      {/* Main content */}
      <main id="main" tabIndex={-1} className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 py-8">
        <MadeWith
          pkg="lens"
          verb="Captioned by"
          version={STATIC_DEMO ? (RECORDED_CAPTION.metadata.lens_version as string | undefined) : lensRelease}
          command={
            result
              ? lensCaptionCommand({
                  backend: result.backend_name,
                  category: result.selected_category,
                  targetBackend: resultBackend,
                })
              : lensCaptionCommand({ backend: backendInfo?.default })
          }
          className="mb-4"
        />
        {/* Input form */}
        <div className="mb-8">
          {STATIC_DEMO && (
            <div className="mb-6">
              <RecordedDemoNote summary="One real argus-lens caption run, replayed below.">
                The parameters show what each knob does; changing them needs a running argus-lens.
              </RecordedDemoNote>
            </div>
          )}
          {/* Input mode switcher */}
          {!STATIC_DEMO && (
          <div className="mb-4 inline-flex rounded-lg border border-border bg-surface p-1">
            {(["url", "upload", "folder", "immich", "manifest"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  // Re-entering the Immich tab retries a failed album load, so show
                  // "Loading albums…" for it rather than the last attempt's error.
                  if (m === "immich" && mode !== "immich") setImmichError(null);
                  setMode(m);
                  setError(null);
                  // The /forge hand-off belongs to the folder batch that set it;
                  // drop it when the user moves to a different input mode so it
                  // can't point at a folder no longer on screen.
                  setCaptionedFolder(null);
                }}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                  mode === m ? "bg-accent-purple text-on-accent" : "text-muted hover:text-foreground"
                }`}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>
          )}

          {/* URL mode */}
          {!STATIC_DEMO && mode === "url" && (
            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 mb-6">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Paste image URL (https://...)"
                required
                className="flex-1 px-4 py-3 rounded-lg bg-surface border border-border text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent-purple/50 focus:border-accent-purple/50 text-sm"
              />
              <button
                type="submit"
                disabled={loading || !imageUrl.trim()}
                className="px-6 py-3 rounded-lg bg-accent-purple text-on-accent font-medium text-sm hover:bg-accent-purple/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
              >
                {loading ? <Spinner label="Analyzing..." /> : "Analyze"}
              </button>
            </form>
          )}

          {/* Upload mode */}
          {mode === "upload" && (
            <div className="mb-6 space-y-3">
              <DropZone
                onFiles={(files) => setUploadFiles((cur) => [...cur, ...files])}
                accept="image/*"
                filter={isImageFile}
                label="Drop images here, or click to browse"
                hint="A single image shows the full breakdown; multiple images run as a batch."
              />
              {uploadFiles.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-medium text-foreground/90">
                    {uploadFiles.length} file{uploadFiles.length > 1 ? "s" : ""}
                  </span>
                  <span className="max-w-md truncate font-mono text-muted">
                    {uploadFiles.map((f) => f.name).join(", ")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setUploadFiles([])}
                    className="cursor-pointer text-muted underline decoration-dotted hover:text-foreground"
                  >
                    clear
                  </button>
                </div>
              )}
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => void runUpload()}
                  disabled={loading || uploadFiles.length === 0}
                  className="px-6 py-3 rounded-lg bg-accent-purple text-on-accent font-medium text-sm hover:bg-accent-purple/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {loading ? (
                    <Spinner label="Captioning..." />
                  ) : (
                    `Caption ${uploadFiles.length || ""} image${uploadFiles.length === 1 ? "" : "s"}`
                  )}
                </button>
                {progress && <ProgressLine done={progress.done} total={progress.total} />}
              </div>
            </div>
          )}

          {/* Immich mode */}
          {mode === "immich" && (
            <div className="mb-6 space-y-3">
              <p className="text-xs text-muted">
                Caption an <ExternalLink className="text-accent-purple-ink hover:text-accent-purple-ink" href="https://immich.app">Immich</ExternalLink>{" "}
                album straight from your photo server — nothing is copied into the dataset. With write-back enabled,
                each caption is pushed to the asset&apos;s description in Immich, and tagged{" "}
                <span className="font-mono">argus-lens</span> so a later run knows lens wrote it.
              </p>
              {immichError ? (
                <div className="rounded-lg border border-accent-red/30 bg-accent-red/5 p-3 text-xs text-accent-red-ink">
                  {immichError}
                  <span className="block mt-1 text-muted">
                    Set <span className="font-mono">IMMICH_URL</span> and{" "}
                    <span className="font-mono">IMMICH_API_KEY</span> on the argus-lens server to enable this mode.
                  </span>
                </div>
              ) : immichAlbums === null ? (
                <p className="text-xs text-muted">Loading albums…</p>
              ) : immichAlbums.length === 0 ? (
                <p className="text-xs text-muted">No albums found on the Immich server.</p>
              ) : (
                <div className="flex flex-col sm:flex-row gap-3">
                  <select
                    aria-label="Album"
                    value={albumId}
                    onChange={(e) => setAlbumId(e.target.value)}
                    className="flex-1 px-4 py-3 rounded-lg bg-surface border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-accent-purple/50 cursor-pointer"
                  >
                    {immichAlbums.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.asset_count} assets)
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void runImmich()}
                    disabled={loading || !albumId}
                    className="px-6 py-3 rounded-lg bg-accent-purple text-on-accent font-medium text-sm hover:bg-accent-purple/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {loading ? <Spinner label="Captioning..." /> : "Caption album"}
                  </button>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4">
                <Toggle checked={writeBack} onChange={setWriteBack} label="Write captions back to Immich" />
                <label className="flex items-center gap-2 text-xs text-muted">
                  Write to
                  <select
                    value={writeBackMode}
                    onChange={(e) => setWriteBackMode(e.target.value as ImmichWriteBackMode)}
                    disabled={!writeBack}
                    className="rounded-md border border-border bg-surface px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-accent-purple/50 disabled:opacity-40 cursor-pointer"
                  >
                    {WRITE_BACK_MODES.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
                {progress && <ProgressLine done={progress.done} total={progress.total} />}
              </div>
              {replacesPeoplesText(writeBack, writeBackMode) && (
                <p className="text-xs text-accent-red-ink">
                  This replaces descriptions a person wrote, and asks before it runs. Descriptions from lens 0.18 or
                  earlier carry no <span className="font-mono">argus-lens</span> tag, so only this mode replaces them.
                </p>
              )}
            </div>
          )}

          {/* Local folder mode */}
          {mode === "folder" && (
            <div className="mb-6 space-y-3">
              <p className="text-xs text-muted">
                Caption every image in a folder on the argus-lens host (e.g. a shared Docker volume). Writes{" "}
                <span className="font-mono text-foreground/80">.txt</span> sidecars next to each image.
              </p>
              <FolderPicker fetcher={listLensFolders} onSelect={setFolderPath} selectedAbs={folderPath} />
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  placeholder="/data/images"
                  className="flex-1 px-4 py-3 rounded-lg bg-surface border border-border text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent-purple/50 text-sm"
                />
                <button
                  type="button"
                  onClick={() => void runFolder()}
                  disabled={loading || !folderPath.trim()}
                  className="px-6 py-3 rounded-lg bg-accent-purple text-on-accent font-medium text-sm hover:bg-accent-purple/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {loading ? <Spinner label="Captioning..." /> : "Caption folder"}
                </button>
              </div>
              <div className="flex flex-wrap gap-5">
                <Toggle checked={recursive} onChange={setRecursive} label="Recursive" />
                <Toggle checked={writeSidecar} onChange={setWriteSidecar} label="Write .txt sidecars" />
                <XmpToggles writeXmp={writeXmp} onWriteXmp={setWriteXmp} overwrite={xmpOverwrite} onOverwrite={setXmpOverwrite} />
              </div>
            </div>
          )}

          {/* Curate manifest mode */}
          {mode === "manifest" && (
            <div className="mb-6 space-y-3">
              <p className="text-xs text-muted">
                Upload a <span className="font-mono text-foreground/80">manifest.jsonl</span> from the Curate step. Each
                row&apos;s <span className="font-mono text-foreground/80">target_profile</span> is applied per image, so
                the parameters below are ignored.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="file"
                  accept=".jsonl,.json,application/x-ndjson"
                  onChange={(e) => setManifestFile(e.target.files?.[0] ?? null)}
                  className="flex-1 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm text-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent-purple/20 file:px-3 file:py-1.5 file:text-accent-purple-ink"
                />
                <button
                  type="button"
                  onClick={() => void runManifest()}
                  disabled={loading || !manifestFile}
                  className="px-6 py-3 rounded-lg bg-accent-purple text-on-accent font-medium text-sm hover:bg-accent-purple/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                >
                  {loading ? <Spinner label="Captioning..." /> : "Caption manifest"}
                </button>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-muted">
                  Export root on the lens host (optional). Lens then reads manifest 2.0 rows from{" "}
                  <span className="font-mono text-foreground/80">export_root/exported_path</span>, which still works
                  after a move export. Leave empty to read each row&apos;s{" "}
                  <span className="font-mono text-foreground/80">abs_path</span> from a volume shared with the curator.
                </span>
                <input
                  type="text"
                  value={manifestExportRoot}
                  onChange={(e) => setManifestExportRoot(e.target.value)}
                  placeholder="/data/out"
                  className="w-full px-4 py-2.5 rounded-lg bg-surface border border-border text-foreground placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent-purple/50 text-sm font-mono"
                />
              </label>
              <div className="flex flex-wrap items-center gap-5">
                <Toggle checked={writeSidecar} onChange={setWriteSidecar} label="Write .txt sidecars" />
                <XmpToggles writeXmp={writeXmp} onWriteXmp={setWriteXmp} overwrite={xmpOverwrite} onOverwrite={setXmpOverwrite} />
                {progress && <ProgressLine done={progress.done} total={progress.total} />}
              </div>
            </div>
          )}

          {/* Parameters — ignored in manifest mode (profiles come from the manifest) */}
          {mode !== "manifest" && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {/* Target Style */}
            <ParamInfo conceptId="target_style">
              <div className="flex gap-2">
                {TARGET_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setTargetStyle(style)}
                    className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                      targetStyle === style
                        ? "bg-accent-purple text-on-accent"
                        : "bg-surface border border-border text-foreground hover:bg-surface-hover"
                    }`}
                  >
                    {style.charAt(0).toUpperCase() + style.slice(1)}
                  </button>
                ))}
              </div>
            </ParamInfo>

            {/* Target Backend */}
            <ParamInfo conceptId="target_backend">
              <select
                aria-label="Target backend"
                value={targetBackend}
                onChange={(e) => setTargetBackend(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-accent-purple/50 cursor-pointer"
              >
                {TARGET_BACKENDS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label} ({tokenBudget(b.value, tokenBudgets)} tokens)
                  </option>
                ))}
              </select>
            </ParamInfo>

            {/* Target Category */}
            <ParamInfo conceptId="target_category">
              <select
                aria-label="Target category"
                value={mode === "immich" ? immichCategory : targetCategory}
                onChange={(e) => (mode === "immich" ? setImmichCategory : setTargetCategory)(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-surface border border-border text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-accent-purple/50 cursor-pointer"
              >
                {(mode === "immich" ? immichCategoryOptions(categories) : categories).map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </ParamInfo>

            {/* Prose Enrichment — not accepted by the upload endpoint (/caption/stream) */}
            {mode !== "upload" && (
            <ParamInfo conceptId="prose_enrichment">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={proseEnrichment}
                  aria-label="Prose enrichment"
                  onClick={() => setProseEnrichment(!proseEnrichment)}
                  className={`relative inline-flex h-8 w-14 items-center rounded-full transition-colors cursor-pointer ${
                    proseEnrichment ? "bg-accent-purple" : "bg-border"
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 transform rounded-full bg-white transition-transform motion-reduce:transition-none ${
                      proseEnrichment ? "translate-x-7" : "translate-x-1"
                    }`}
                  />
                </button>
                <span className="text-sm text-foreground/80">
                  {proseEnrichment ? "Enabled" : "Disabled"}
                </span>
              </div>
            </ParamInfo>
            )}
          </div>
          )}

          {/* Tag ↔ prose balance — applies to every mode except manifest (row-driven) */}
          {mode !== "manifest" && (
            <div className="mt-4">
              <HybridBalance presets={hybridPresets} value={hybrid} onChange={onHybridChange} />
            </div>
          )}

          <LensBackends info={backendInfo} choice={captionBackend} onChoose={setCaptionBackend} />
        </div>

        {/* Error */}
        {error && (
          <div className="mb-6 p-4 rounded-lg border border-accent-red/30 bg-accent-red/5 text-accent-red-ink text-sm">
            {error}
          </div>
        )}

        {/* Batch results (folder / manifest) */}
        {mode !== "url" && batchResult && (
          <BatchCaptionResults result={batchResult} source={batchSource} />
        )}

        {/* Next stage: a captioned folder on the lens host is exactly what forge
            wants. No trigger word rides along — this page does not write one
            into the captions, so forge's own slug of the folder name is as good
            a guess as any, and its placeholder shows what that will be. */}
        {captionedFolder && (
          <div className="mt-4">
            <StageHandoff href={`/forge?export=${encodeURIComponent(captionedFolder)}`} />
          </div>
        )}

        {/* Single-image result (URL mode, or a one-file upload) */}
        {(mode === "url" || mode === "upload") && result && (
          <div className="grid grid-cols-1 lg:grid-cols-[380px_1fr] gap-6">
            {/* Left: image */}
            <div className="space-y-4">
              {STATIC_DEMO ? (
                <figure className="space-y-2">
                  <div className="rounded-lg overflow-hidden border border-border bg-surface">
                    {/* eslint-disable-next-line @next/next/no-img-element -- static export, images unoptimized */}
                    <img
                      src={RECORDED_CAPTION_IMAGE.src}
                      width={RECORDED_CAPTION_IMAGE.width}
                      height={RECORDED_CAPTION_IMAGE.height}
                      alt={RECORDED_CAPTION_IMAGE.alt}
                      className="w-full h-auto max-h-[600px] object-contain"
                    />
                  </div>
                  <figcaption className="px-1 text-xs leading-relaxed text-muted">
                    <ExternalLink
                      href={RECORDED_CAPTION_IMAGE.sourceUrl}
                      className="underline hover:text-foreground"
                    >
                      {RECORDED_CAPTION_IMAGE.attribution}
                    </ExternalLink>
                  </figcaption>
                </figure>
              ) : (
                <>
                  <ImagePreview url={analyzedUrl} />
                  <div className="text-xs text-muted truncate px-1">
                    {analyzedUrl}
                  </div>
                </>
              )}
              <div className="px-1 flex items-center gap-2">
                <span className="text-xs text-muted">Backend:</span>
                <span className="text-xs text-accent-purple-ink font-medium">
                  {result.backend_name}
                </span>
              </div>
              <ExportButtons result={result} finalVariant={finalVariant} imageUrl={analyzedUrl} />
              {lastSingle && (
                <button
                  type="button"
                  onClick={recaptionLast}
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-lg border border-accent-purple/40 bg-accent-purple/10 text-accent-purple-ink text-sm font-medium hover:bg-accent-purple/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  {loading ? (
                    <Spinner label="Re-captioning..." />
                  ) : (
                    <>
                      Re-caption with this balance
                      <span className="ml-1.5 font-mono text-xs text-accent-purple-ink">
                        {hybrid.proseBias != null
                          ? `prose_bias ${hybrid.proseBias.toFixed(2)}`
                          : hybrid.preset}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* Right: caption data */}
            <div className="space-y-6 scrollbar-thin">
              <SubjectCount result={result} />
              <RefinementRecord result={result} />
              <CaptionVariants
                result={result}
                backend={resultBackend}
                budgets={tokenBudgets}
                finalVariant={finalVariant}
                onChooseFinal={(variant) => setFinalVariant(finalChoice(result, variant))}
              />
              <RawOutputs result={result} />
              <AutoRemoved result={result} />
              <CaptionExplain result={result} />
            </div>
          </div>
        )}

        {/* Empty state */}
        {(mode === "url" || mode === "upload" ? !result && !batchResult : !batchResult) && !loading && !error && (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-16 h-16 rounded-2xl bg-surface border border-border flex items-center justify-center mb-4">
              <svg
                className="w-8 h-8 text-muted"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.41a2.25 2.25 0 013.182 0l2.909 2.91m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
                />
              </svg>
            </div>
            <h2 className="text-lg font-medium text-muted mb-1">
              {mode === "url"
                ? "Paste an image URL to get started"
                : mode === "upload"
                  ? "Drop images anywhere on this page"
                  : mode === "folder"
                    ? "Pick a folder to batch-caption"
                    : mode === "immich"
                      ? "Pick an Immich album to batch-caption"
                      : "Upload a curate manifest to batch-caption"}
            </h2>
            <p className="text-sm text-muted max-w-md">
              {mode === "url"
                ? "Argus Lens will generate structured caption variants optimised for LoRA training, with raw model outputs and auto-removed tag analysis."
                : "Argus Lens writes a .txt sidecar next to each image using the LoRA-optimised final caption — ready to drop straight into training."}
            </p>

            {/* Quick reference */}
            <div className="mt-12 w-full max-w-2xl text-left">
              <h3 className="text-xs font-semibold tracking-widest text-muted uppercase mb-4 text-center">
                Pipeline Overview
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <PipelineStep
                  number={1}
                  title="Multi-model inference"
                  description="WD14 produces booru tags; Florence-2 / BLIP-2 generate natural language prose. Both run in parallel via the hybrid pipeline."
                />
                <PipelineStep
                  number={2}
                  title="Fragment classification"
                  description="Each tag or phrase is classified into: identity, wardrobe, pose/composition, setting, lighting, action. The training caption fills pose/composition first and leaves identity out, since the LoRA learns identity from the pixels."
                />
                <PipelineStep
                  number={3}
                  title="Redundancy filtering"
                  description="Prose clauses whose content words overlap with existing tags are removed. Novel clauses are kept for enrichment."
                />
                <PipelineStep
                  number={4}
                  title="Token-budget assembly"
                  description="Fragments are assembled into caption variants per category, respecting the target backend's CLIP/T5 token limit."
                />
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Footer */}
      <SiteFooter
        poweredBy={
          <ExternalLink
            href="https://github.com/smk762/argus-lens"
            className="text-accent-purple-ink hover:text-accent-purple-ink transition-colors"
          >
            argus-lens
          </ExternalLink>
        }
        right="MIT License"
      />
    </div>
  );
}

function ProgressLine({ done, total }: { done: number; total: number }) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className="flex min-w-40 flex-1 items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-hover">
        <div
          className="h-full rounded-full bg-accent-purple transition-all duration-300 ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="shrink-0 font-mono text-xs tabular-nums text-accent-purple-ink">
        {done} / {total}
      </span>
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path
          className="opacity-75"
          fill="currentColor"
          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
        />
      </svg>
      {label}
    </span>
  );
}

/** The .xmp toggle, plus lens ≥ 0.7's merge/overwrite choice once it's on. */
function XmpToggles({
  writeXmp,
  onWriteXmp,
  overwrite,
  onOverwrite,
}: {
  writeXmp: boolean;
  onWriteXmp: (v: boolean) => void;
  overwrite: boolean;
  onOverwrite: (v: boolean) => void;
}) {
  return (
    <>
      <Toggle
        checked={writeXmp}
        onChange={onWriteXmp}
        label={writeXmp && !overwrite ? "Write .xmp sidecars (merge into existing)" : "Write .xmp sidecars"}
      />
      {writeXmp && <Toggle checked={overwrite} onChange={onOverwrite} label="Replace existing .xmp" />}
    </>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-foreground/80">
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${
          checked ? "bg-accent-purple" : "bg-border"
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform motion-reduce:transition-none ${
            checked ? "translate-x-[18px]" : "translate-x-1"
          }`}
        />
      </button>
      {label}
    </label>
  );
}

function PipelineStep({
  number,
  title,
  description,
}: {
  number: number;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-surface p-4">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-6 h-6 rounded-full bg-accent-purple/20 border border-accent-purple/40 flex items-center justify-center text-xs font-bold text-accent-purple-ink">
          {number}
        </span>
        <span className="text-sm font-medium text-foreground">{title}</span>
      </div>
      <p className="text-xs text-muted leading-relaxed">{description}</p>
    </div>
  );
}
