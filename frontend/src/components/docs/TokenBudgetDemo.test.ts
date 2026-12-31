// The first render is all this needs, so it goes to static HTML in node, with no DOM.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { TokenBudgetDemo } from "./TokenBudgetDemo";

// No real budget drops a fragment and keeps a lower-priority one. At 90 tokens
// setting (34) doesn't fit after the first three (60), but lighting (26) does.
vi.mock("@/types", () => ({
  TARGET_BACKENDS: [{ value: "test-90", label: "Test 90", tokens: 90 }],
}));

describe("TokenBudgetDemo", () => {
  it("names the fragments it skipped instead of calling them the lowest-priority ones", () => {
    const html = renderToStaticMarkup(createElement(TokenBudgetDemo));
    const summary = html.slice(html.indexOf("<p"), html.indexOf("</p>")).replace(/<[^>]*>/g, "");

    expect(summary).toContain("90 tokens");
    expect(summary).toContain("skipped: setting, prose.");
    expect(summary).not.toContain("lowest-priority");
  });
});
