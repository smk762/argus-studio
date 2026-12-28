import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Compose and README defaults the audit packs check. Each assertion is false on
// dev and true with the fix, so validate_patch can tell the two trees apart.

const repo = join(process.cwd(), "..");
const hasRepo = existsSync(join(repo, "compose.yaml"));
if (!hasRepo) {
  throw new Error(`compose.yaml not found at ${repo}; refusing to skip the handoff checks`);
}
const read = (name: string) => readFileSync(join(repo, name), "utf8");
/** Lines with `#` comments dropped, so a commented example cannot satisfy a default. */
const code = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/(^|\s)#.*$/, ""))
    .join("\n");

describe("handoff defaults", () => {
  it("an empty ARGUS_ALLOWED_BACKENDS does not widen to every backend", () => {
    const compose = code(read("compose.yaml"));
    expect(compose).toContain(
      "- ARGUS_LENS_ALLOWED_BACKENDS=${ARGUS_LENS_ALLOWED_BACKENDS:-${ARGUS_ALLOWED_BACKENDS:-${ARGUS_LENS_BACKEND:-${ARGUS_BACKEND:-hybrid}}}}\n",
    );
    expect(compose).not.toMatch(/ALLOWED_BACKENDS-/);
  });

  it("proof purge does not follow DEVMODE", () => {
    const compose = code(read("compose.yaml"));
    expect(compose).toMatch(/ARGUS_PROOF_DEVMODE:\s*\$\{PROOF_DEVMODE:-0\}/);
    expect(compose).not.toMatch(/ARGUS_PROOF_DEVMODE:[^\n]*\$\{ARGUS_DEVMODE/);
  });

  it("a blank HOME does not mount lens caches on the host root", () => {
    const compose = code(read("compose.yaml"));
    expect(compose).toMatch(
      /\$\{HF_CACHE_DIR:-\$\{HOME:-\.\}\/\.cache\/huggingface\}:\/home\/lens\/\.cache\/huggingface/,
    );
    expect(compose).toMatch(
      /\$\{WD14_CACHE_DIR:-\$\{HOME:-\.\}\/\.cache\/wd14_tagger\}:\/home\/lens\/\.cache\/wd14_tagger/,
    );
    expect(compose).toMatch(/\$\{RAM_CACHE_DIR:-\$\{HOME:-\.\}\/\.cache\/ram_plus\}:\/home\/lens\/\.cache\/ram_plus/);
  });

  it("mask gets echo's caller token under echo's current name or the older one", () => {
    // Audit pack-argus-studio-c43c2204cc: ARGUS_ECHO_API_TOKEN in .env never reached mask, which then sent no token.
    expect(code(read("compose.yaml"))).toContain("ECHO_API_TOKEN: ${ARGUS_ECHO_API_TOKEN:-${ECHO_API_TOKEN:-}}\n");
    const env = read(".env.example");
    expect(env).toMatch(/^# ARGUS_ECHO_API_TOKEN=$/m);
    expect(env).not.toMatch(/^# ECHO_API_TOKEN=$/m);
  });

  it("the docs say the studio's Origin check does not stop a script", () => {
    // Audit pack-argus-studio-45779c6858: a reader could take the check for a write gate.
    expect(read("README.md")).toContain("stops other sites' pages, not a script");
    expect(read("frontend/src/lib/serviceProxy.ts")).toContain("This stops browsers only");
  });

  it("a blank HOME does not mount curator caches, or any other, on the host root", () => {
    // Audit pack-argus-studio-2ca3d2bc78: curator's three still used a bare ${HOME}.
    const compose = code(read("compose.yaml"));
    for (const dir of [".cache/argus_curator", ".cache/huggingface", ".insightface"]) {
      expect(compose).toContain(`:-\${HOME:-.}/${dir}}:/home/curator/${dir}\n`);
    }
    expect(compose).not.toMatch(/\$\{HOME\}|\$HOME\b/);
  });

  it("the wire-drift job closes a green sync's blocked issue", () => {
    const yml = read(".github/workflows/wire-drift.yml");
    const start = yml.indexOf("id: pr");
    const end = yml.indexOf("steps.pull.outcome == 'failure'");
    const prStep = yml.slice(start, end);
    expect(prStep).toContain('blocked="Wire schema sync blocked"');
    expect(prStep).toContain("gh issue close");
  });

  it("the GPU lock directory is created with tmpfiles before the first up", () => {
    const readme = read("README.md");
    expect(readme).toContain("echo 'd /run/argus-gpu 2770 root argus -'");
    expect(readme).toContain("sudo systemd-tmpfiles --create /etc/tmpfiles.d/argus-gpu.conf");
  });

  it("a trusted LAN leaves delete, move and bake off", () => {
    expect(read("README.md")).toContain(
      "Leave `ARGUS_CURATOR_ALLOW_DELETE`, `ARGUS_CURATOR_ALLOW_MOVE` and `ARGUS_ATLAS_ALLOW_BAKE` off",
    );
  });

  it("the provenance records the omitted athlete photographs", () => {
    const prov = read("frontend/public/curator-sample/PROVENANCE.md");
    expect(prov).toContain("14 photographs of real athletes (10 unaltered PD12M");
    expect(prov).toContain("4 files derived from them");
  });

  it("the public sample does not ship the athletes' biometric reads", () => {
    const prov = read("frontend/public/curator-sample/PROVENANCE.md");
    expect(prov).toContain("not shipped");
    expect(prov).toContain("biometric reads");
  });

  it("a failed wire-drift compare does not look like human commits", () => {
    const yml = read(".github/workflows/wire-drift.yml");
    expect(yml).toMatch(/if ! others=\$\(gh api /);
    expect(yml).toContain("could not compare");
    expect(yml).toContain("did not return a commit count");
  });

  it("CI checks that main follows dev", () => {
    const yml = read(".github/workflows/branch-rules.yml");
    expect(yml).toMatch(/name: Branch rules/);
    expect(yml).toContain(
      "uses: smk762/argus-ci/.github/workflows/branch-rules.yml@0c81df89e7b32c9f5f852e0219a509ff81d7998f # v1.6.0",
    );
  });
});
