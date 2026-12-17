// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { BatchCaptionResult } from "@/types";

import { BatchCaptionResults } from "./BatchCaptionResults";

afterEach(cleanup);

const base: BatchCaptionResult = {
  total: 3,
  captioned: 1,
  failed: 0,
  results: [{ rel_path: "dog.jpg", final_caption: "A dog on a beach." }],
  errors: [],
};

describe("BatchCaptionResults", () => {
  it("lists an Immich write-back's skips with their reasons, apart from the errors (#356)", () => {
    render(
      <BatchCaptionResults
        source="Immich · Holiday"
        result={{
          ...base,
          skipped: 2,
          skips: [
            { rel_path: "cat.jpg", reason: "has a description lens did not write" },
            { rel_path: "owl.jpg", reason: "has a description lens wrote" },
          ],
        }}
      />,
    );
    expect(screen.getByText("Skipped").parentElement?.textContent).toContain("2");
    expect(screen.getByText("2 skipped by the write-back mode")).toBeTruthy();
    expect(screen.getByText("cat.jpg").parentElement?.textContent).toBe("cat.jpg: has a description lens did not write");
    expect(screen.queryByText(/error/)).toBeNull();
  });

  it("shows no skipped count for a run lens sent none for", () => {
    render(<BatchCaptionResults source="/data/images" result={base} />);
    expect(screen.queryByText("Skipped")).toBeNull();
    expect(screen.queryByText(/skipped by the write-back mode/)).toBeNull();
  });
});
