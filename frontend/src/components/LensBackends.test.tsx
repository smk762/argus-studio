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
});
