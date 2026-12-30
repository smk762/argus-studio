// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { LensBackends, LENS_ALLOWED_BACKENDS_ENV } from "./LensBackends";
import type { LensBackendInfo } from "@/lib/lensApi";

afterEach(cleanup);

const info: LensBackendInfo = {
  default: "hybrid",
  allowed: ["hybrid", "florence2"],
  backends: [
    { name: "hybrid", kind: "composite", available: true, allowed: true },
    { name: "florence2", kind: "local", available: true, allowed: true },
  ],
};

describe("LensBackends", () => {
  it("shows the lens server's configured allowed-backends variable", () => {
    render(<LensBackends info={info} choice="" onChoose={() => undefined} />);

    expect(screen.getByText(LENS_ALLOWED_BACKENDS_ENV)).toBeTruthy();
    expect(screen.queryByText("ARGUS_ALLOWED_BACKENDS")).toBeNull();
  });

  // Audit pack-argus-studio-daf58477f9: the count included backends whose row reads "not allowed here".
  it("counts only the backends whose row says available", () => {
    const pinned: LensBackendInfo = {
      default: "hybrid",
      allowed: ["hybrid"],
      backends: [
        { name: "hybrid", kind: "composite", available: true, allowed: true },
        { name: "florence2", kind: "local", available: true, allowed: false },
        { name: "joycaption", kind: "local", available: false, allowed: true },
        // A lens from before per-request selection sends no `allowed`.
        { name: "wd14", kind: "local", available: true },
      ],
    };
    render(<LensBackends info={pinned} choice="" onChoose={() => undefined} />);

    expect(screen.getByText("(2 of 4 available)")).toBeTruthy();
    expect(screen.getAllByText("available")).toHaveLength(2);
    expect(screen.getByText("not allowed here")).toBeTruthy();
  });
});
