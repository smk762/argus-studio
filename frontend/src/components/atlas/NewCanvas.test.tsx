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

// Audit pack-argus-studio-90f45b97ee
describe("the number fields", () => {
  beforeEach(() => type(/^AOI/, "10,45,11,46"));

  it("blocks the build and says why when a sea level is not a number", () => {
    for (const bad of ["0,5", "10m"]) {
      type(/^Sea level/, bad);
      expect(build().disabled, bad).toBe(true);
      expect(screen.getByText(/^Sea level needs a plain number/)).toBeTruthy();
    }
    type(/^Sea level/, "-0.5");
    expect(build().disabled).toBe(false);
    expect(screen.queryByText(/^Sea level needs/)).toBeNull();
  });

  it("needs a size in the chosen mode", () => {
    type(/^Long side/, "1024px");
    expect(build().disabled).toBe(true);
    type(/^Canvas size by/, "resolution");
    expect(screen.getByText(/^Resolution needs a number above 0/)).toBeTruthy();
    type(/^Resolution/, "0");
    expect(build().disabled).toBe(true);
    type(/^Resolution/, "12.5");
    expect(build().disabled).toBe(false);
  });

  it("sends the numbers it shows, and leaves out a blank sea level", async () => {
    fireEvent.click(build());
    await waitFor(() => expect(createControls).toHaveBeenCalledTimes(1));
    expect(createControls.mock.calls[0][0]).toMatchObject({ long_side: 1024, sea_level: undefined, resolution: undefined });
  });
});
