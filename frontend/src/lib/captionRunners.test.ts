import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Audit packs argus-studio-105776a584 and -dd2a647067: there is no DOM test setup, so hold the page's runners to it here.
describe("the caption page's runners", () => {
  const page = readFileSync(join(process.cwd(), "src/app/(caption)/page.tsx"), "utf8");
  const runner = (name: string) => {
    const from = page.indexOf(`const ${name} = async`);
    expect(from, name).toBeGreaterThan(-1);
    // A missing end (indexOf's -1) must fail, not slice to the end of the page, where a later runner's code could
    // pass for this one's (audit pack-argus-studio-f557d131a3).
    const to = page.indexOf("\n  };\n", from);
    expect(to, `${name}'s closing "  };"`).toBeGreaterThan(from);
    const body = page.slice(from, to);
    expect(body.slice(1).match(/\bconst run[A-Z]\w* = async\b/)?.[0], `${name} runs into the next runner`).toBeUndefined();
    return body;
  };

  it.each(["runUrl", "runFolder", "runManifest", "runUpload", "runImmich"])("%s is tracked and resets through its run", (name) => {
    const body = runner(name);
    expect(body).toMatch(/const run = runs\.current\.begin\(/);
    expect(body).toMatch(/finally \{\s*run\.finish\(resetRun\);\s*\}/);
    expect(body).toMatch(/if \(!run\.shows\(/);
    expect(body).not.toMatch(/setLoading\(false\)/);
  });
});
