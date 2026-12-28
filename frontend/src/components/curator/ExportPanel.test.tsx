// @vitest-environment jsdom
// Audit pack-argus-studio-fdafa52421: a panel that went away during the transfer still started captioning,
// with nothing left to stop it or to show how it ended.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Health, NormalizedExportResult } from "@/lib/curatorApi";

import { ExportPanel } from "./ExportPanel";
import { defaultFilters, type ImageResult, type ScanSummary } from "./types";

vi.mock("@/lib/curatorEnv", async (original) => ({
  ...(await original<typeof import("@/lib/curatorEnv")>()),
  isLive: () => true,
}));

const exportSelectionStream = vi.fn<() => Promise<NormalizedExportResult>>();
vi.mock("@/lib/curatorApi", async (original) => ({
  ...(await original<typeof import("@/lib/curatorApi")>()),
  allowsExport: () => true,
  allowsMove: () => true,
  allowsExportSidecars: () => true,
  speaksSupportedManifest: () => true,
  exportSelectionStream: () => exportSelectionStream(),
}));

type CaptionOptions = { signal: AbortSignal };
const captionManifestStream = vi.fn<(jsonl: string, onProgress: unknown, options: CaptionOptions) => Promise<unknown>>();
vi.mock("@/lib/lensApi", async (original) => ({
  ...(await original<typeof import("@/lib/lensApi")>()),
  captionManifestStream: (jsonl: string, onProgress: unknown, options: CaptionOptions) =>
    captionManifestStream(jsonl, onProgress, options),
}));

const row = { rel_path: "a.jpg", abs_path: "/data/images/a.jpg", score: 0.9, passed: true, crop: null, faces: [] } as unknown as ImageResult;
const summary = {
  scan_id: "s1",
  total: 1,
  results: [row],
  face_clusters: [],
  target_profile: { target_category: "identity" },
} as unknown as ScanSummary;
const exported = {
  dest: "/data/out/set",
  mode: "copy",
  copied: 1,
  skipped: 0,
  manifestGap: null,
  manifest_version: "2.1",
  exported_paths: { "a.jpg": "a.jpg" },
  exported_abs_paths: { "a.jpg": "/data/out/set/a.jpg" },
} as unknown as NormalizedExportResult;

const onCaptionsCut = vi.fn();

function startExport() {
  const view = render(
    <ExportPanel
      summary={summary}
      selectedResults={[row]}
      health={{} as Health}
      filters={defaultFilters()}
      onUseKeepSet={vi.fn()}
      onCaptionsCut={onCaptionsCut}
    />,
  );
  fireEvent.click(screen.getByRole("checkbox", { name: /^Then caption/ }));
  fireEvent.click(screen.getByRole("button", { name: /^Export 1 \+ manifest \+ caption/ }));
  return view;
}

beforeEach(() => {
  onCaptionsCut.mockReset();
  exportSelectionStream.mockReset().mockResolvedValue(exported);
  captionManifestStream.mockReset().mockResolvedValue({ total: 1, captioned: 1, failed: 0 });
});
afterEach(cleanup);

it("captions an export whose panel is still there", async () => {
  startExport();
  expect(await screen.findByText(/^Captioned 1\/1/)).toBeTruthy();
  expect(onCaptionsCut).not.toHaveBeenCalled();
});

it("starts no captioning after the panel went away mid-transfer, and tells the page", async () => {
  let land: (result: NormalizedExportResult) => void = () => {};
  exportSelectionStream.mockReturnValue(new Promise((resolve) => (land = resolve)));
  const view = startExport();
  view.unmount();
  await act(async () => land(exported));
  await waitFor(() => expect(onCaptionsCut).toHaveBeenCalledTimes(1));
  expect(onCaptionsCut.mock.calls[0][0]).toContain("/data/out/set");
  expect(onCaptionsCut.mock.calls[0][0]).toContain("Caption that folder in Lens.");
  expect(captionManifestStream).not.toHaveBeenCalled();
});

it("does not send anyone to caption the shared export root, which would rewrite other exports' captions", async () => {
  let land: (result: NormalizedExportResult) => void = () => {};
  exportSelectionStream.mockReturnValue(new Promise((resolve) => (land = resolve)));
  startExport().unmount();
  await act(async () => land({ ...exported, dest: "/data/out/" }));
  await waitFor(() => expect(onCaptionsCut).toHaveBeenCalledTimes(1));
  expect(onCaptionsCut.mock.calls[0][0]).toContain("shared export root");
  expect(onCaptionsCut.mock.calls[0][0]).not.toContain("Caption that folder in Lens.");
});

it("stops captioning that is under way, and tells the page", async () => {
  captionManifestStream.mockImplementation(
    (_jsonl, _onProgress, { signal }) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error))),
  );
  const view = startExport();
  await waitFor(() => expect(captionManifestStream).toHaveBeenCalledTimes(1));
  view.unmount();
  await waitFor(() => expect(onCaptionsCut).toHaveBeenCalledTimes(1));
});
