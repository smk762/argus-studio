import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { denylistFromEnv, opsecFindings } from "@dragonhound/argus-cortex/opsec";
import { describe, expect, it } from "vitest";

// The docs opsec gate: every published docs source must pass argus-cortex's rules, which refuse a private address, a home
// or host path, an email, user@host or a denylisted term. Swap in a placeholder (`<GPU_HOST>`, `<LAN_HOST>`,
// `<AGENT_HOST>`) or a container path. The rules and their tests live in argus-cortex (web/src/opsec.ts). That is Studio's own
// /docs pages and the concept registry they render (src/content/concepts.ts);
// the setup guides and package docs moved to argus-handbook, which runs its own
// gate. CI supplies the private denylist as the DOCS_OPSEC_DENYLIST secret.
const ROOT = join(__dirname, "..");
const PUBLISHED = [join(ROOT, "app", "docs"), join(ROOT, "content")];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(md|mdx|ts|tsx)$/.test(name) && !name.endsWith(".test.ts") ? [p] : [];
  });
}

describe("published docs opsec gate", () => {
  // Throws in GitHub Actions when the secret is empty, so a misnamed one can't pass every page. OPSEC_NO_DENYLIST=1 is
  // for a run that gets no secrets.
  const denylist = denylistFromEnv(process.env, { variable: "DOCS_OPSEC_DENYLIST" });
  for (const file of PUBLISHED.flatMap(files)) {
    it(relative(ROOT, file), () => {
      expect(opsecFindings(readFileSync(file, "utf8"), denylist)).toEqual([]);
    });
  }
});
