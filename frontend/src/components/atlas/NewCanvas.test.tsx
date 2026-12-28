// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AtlasInputs, OsmExtract } from "@/lib/atlasApi";

import { NewCanvas } from "./NewCanvas";

const createControls = vi.fn<(request: Record<string, unknown>) => Promise<{ job_id: string }>>();
vi.mock("@/lib/atlasApi", async (original) => ({
  ...(await original<typeof import("@/lib/atlasApi")>()),
  createControls: (request: Record<string, unknown>) => createControls(request),
}));

const extract = (name: string, bbox: number[]): OsmExtract => ({
  name,
  bbox,
  zoom: 11,
  osm_base: null,
  layers: { water: `${name}/water.geojson` },
});
const inputs: AtlasInputs = {
  root: "/data/dem",
  dems: ["a.tif"],
  vectors: [],
  osm: [extract("garda", [10, 45, 11, 46]), extract("reunion", [55, -22, 56, -20])],
};

const field = (name: RegExp) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: RegExp, value: string) => fireEvent.change(field(name), { target: { value } });
const build = () => screen.getByRole<HTMLButtonElement>("button", { name: "Build controls" });

beforeEach(() => {
  createControls.mockReset().mockResolvedValue({ job_id: "j1" });
  render(<NewCanvas inputs={inputs} canGdal canOsm onCreated={vi.fn()} onInputsChanged={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /New canvas/ }));
  type(/^DEM/, "a.tif");
});
afterEach(cleanup);

// Audit pack-argus-studio-000caf0ff0
describe("the AOI an extract fills in", () => {
  it("follows the extract until the operator edits it", () => {
    type(/^OSM layers/, "garda");
    expect(field(/^AOI/).value).toBe("10,45,11,46");
    type(/^OSM layers/, "reunion");
    expect(field(/^AOI/).value).toBe("55,-22,56,-20");
    type(/^OSM layers/, "");
    type(/^OSM layers/, "garda");
    expect(field(/^AOI/).value).toBe("10,45,11,46");
  });

  it("stays once it is the operator's", () => {
    type(/^OSM layers/, "garda");
    type(/^AOI/, "10.2,45.2,10.8,45.8");
    type(/^OSM layers/, "reunion");
    expect(field(/^AOI/).value).toBe("10.2,45.2,10.8,45.8");
  });
});

