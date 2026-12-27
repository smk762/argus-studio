// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Preflight } from "@/lib/darkroomApi";

import { PreflightPanel } from "./PreflightPanel";

afterEach(cleanup);

const warned = (rule: string | null): Preflight => ({
  mode: "nsfw",
  enforcing_policy: "adult-granular",
  advisory_policies: [],
  thinking: "fast",
  user_prompt: "a prompt",
  expanded_prompt: null,
  final_prompt: "a prompt",
  negative_prompt: "",
  framed_text: "a prompt",
  outcome: "warning",
  refusal: null,
  warnings: [{ policy: "adult-granular", rule, explanation: null }],
  results: {
    "adult-granular": {
      state: "flagged",
      result: { safe: false, rules: rule ? [rule] : [], explanation: null, model: null, thinking: "fast" },
      error: null,
    },
  },
});

describe("PreflightPanel warnings", () => {
  it("names the rule that fired", () => {
    const { container } = render(<PreflightPanel preflight={warned("C. Something")} />);
    expect(container.textContent).toContain("Rule C. Something fired under adult-granular");
  });

  it("says so when darkroom sends no rule", () => {
    const { container } = render(<PreflightPanel preflight={warned(null)} />);
    expect(container.textContent).toContain("Judged unsafe, with no rule named, under adult-granular");
  });
});
