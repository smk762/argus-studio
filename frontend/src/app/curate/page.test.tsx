// @vitest-environment jsdom
// Audit pack-argus-studio-418a9153af: two refetches after two deletes can answer out of order.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ImageResult, ScanSummary } from "@/components/curator/types";

import CuratePage from "./page";

vi.mock("@/lib/curatorEnv", async (original) => ({
  ...(await original<typeof import("@/lib/curatorEnv")>()),
  isLive: () => true,
}));

const getScan = vi.fn<() => Promise<ScanSummary>>();
const getWholeScan = vi.fn<() => Promise<ScanSummary>>();
vi.mock("@/lib/curatorApi", async (original) => ({
  ...(await original<typeof import("@/lib/curatorApi")>()),
  getHealth: () => Promise.reject(new Error("off")),
  getDetectors: () => Promise.reject(new Error("off")),
  listScans: () => Promise.resolve(null),
  getScan: () => getScan(),
  getWholeScan: () => getWholeScan(),
}));

// The page's own state is under test, so its panels are stand-ins: the export panel reports a move per button.
vi.mock("@/lib/deepLink", () => ({ useDeepLink: () => {} }));
vi.mock("@/components/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/curator/FolderPicker", () => ({ FolderPicker: () => null }));
vi.mock("@/components/curator/IngestPanel", () => ({ IngestPanel: () => null }));
vi.mock("@/components/curator/ScanConfigPanel", () => ({ ScanConfigPanel: () => null }));
vi.mock("@/components/curator/FacetRail", () => ({ FacetRail: () => null }));
vi.mock("@/components/curator/SelectionInsights", () => ({ SelectionInsights: () => null }));
vi.mock("@/components/curator/ScanSummaryPanel", () => ({ ScanSummaryPanel: () => null }));
vi.mock("@/components/curator/ResultsGrid", () => ({
  ResultsGrid: ({ results }: { results: ImageResult[] }) => <p data-testid="grid">{results.map((r) => r.rel_path).join(" ")}</p>,
}));
vi.mock("@/components/curator/ExportPanel", () => ({
  ExportPanel: ({ onMoved }: { onMoved: (scanId: string, moved: string[]) => void }) =>
    ["a", "b"].map((path) => (
      <button key={path} type="button" onClick={() => onMoved("s1", [path])}>
        move {path}
      </button>
    )),
}));

const scan = (...paths: string[]) =>
  ({
    scan_id: "s1",
    folder: "/data/images",
    total: paths.length,
    passed: paths.length,
    rejected: 0,
    duplicates: 0,
    similar_clusters: 0,
    reject_reasons: {},
    face_clusters: [],
    results: paths.map((rel_path) => ({ rel_path, abs_path: `/data/images/${rel_path}`, passed: true, score: 1, reject_reasons: [] })),
  }) as unknown as ScanSummary;

beforeEach(() => {
  // A stand-in, since a newer Node's own `localStorage` hides jsdom's.
  const history = JSON.stringify([{ scan_id: "s1", folder: "/data/images", total: 3, at: 0 }]);
  vi.stubGlobal("localStorage", { getItem: () => history, setItem: () => {}, removeItem: () => {} });
  getWholeScan.mockReset().mockResolvedValue(scan("a", "b", "c"));
  getScan.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps removed rows out of the grid when an older refetch answers last", async () => {
  const answers: ((fresh: ScanSummary) => void)[] = [];
  getScan.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  render(<CuratePage />);
  fireEvent.click(await screen.findByRole("button", { name: /\/data\/images/ }));
  expect((await screen.findByTestId("grid")).textContent).toBe("a b c");
  // The page notes which scan is on screen in an effect, which can run after the grid is found.
  await act(async () => {});

  fireEvent.click(screen.getByRole("button", { name: "move a" }));
  fireEvent.click(screen.getByRole("button", { name: "move b" }));
  expect(answers).toHaveLength(2);
  await act(async () => answers[1](scan("c")));
  await act(async () => answers[0](scan("b", "c")));
  expect(screen.getByTestId("grid").textContent).toBe("c");
});
