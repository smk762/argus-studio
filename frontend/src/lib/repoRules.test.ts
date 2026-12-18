import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// INVARIANTS.md's rules that are about the shape of the repo rather than the
// behaviour of a module. Each test here is the check a row of that table names,
// so a rule and its enforcement move together.

const frontend = process.cwd();
const repo = join(frontend, "..");
const read = (path: string) => readFileSync(path, "utf8");
/** A file's lines with `#` comments dropped, for YAML, Dockerfiles and env files. */
const code = (text: string) =>
  text
    .split("\n")
    .map((line) => line.replace(/(^|\s)#.*$/, ""))
    .join("\n");

const isSource = (name: string) => /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name);

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) sources(path, out);
    else if (isSource(name)) out.push(path);
  }
  return out;
}

// The repo root is absent when only frontend/ is mounted (the Docker recipe in
// CLAUDE.md). CI checks out the whole repo, so there the root rules must run.
const hasRepo = existsSync(join(repo, "compose.yaml"));

/**
 * The name of the call whose argument list holds the call at `at` as its whole argument, or null. `at` is the
 * start of that call. Only whitespace may sit between it and the preceding `(` or `,`, and only whitespace
 * between its `)` and the following `,` or `)`, so `f(devMode())` gives "f" while `f(blur = devMode())`,
 * `f(devMode() && x)` and `f(devMode() ? x : y)` give null: the value would escape into a larger expression
 * (audit pack-argus-studio-162ec52d01). `f(g(devMode()))` gives "g". Inside an object or array literal the value
 * is not a direct argument, so an unclosed `{` or `[` gives null: `f({ blur: devMode() })` and `f([devMode()])`.
 * `text` is the whole file, so a call wrapped one argument per line is still found (audit pack-argus-studio-12ec712342).
 */
export function enclosingCall(text: string, at: number): string | null {
  if (!callIsWholeArgument(text, at)) return null;
  let depth = 0;
  for (let j = at - 1; j >= 0; j -= 1) {
    const c = text[j];
    if (c === ")" || c === "}" || c === "]") depth += 1;
    else if (c === "(" || c === "{" || c === "[") {
      if (depth === 0) return c === "(" ? (/([A-Za-z_$][\w$]*)\s*$/.exec(text.slice(0, j))?.[1] ?? null) : null;
      depth -= 1;
    }
  }
  return null;
}

/**
 * True when the call starting at `at` is one entire argument. The text back to the preceding `(` or `,`, and
 * the text after the call's matching `)`, is only whitespace (audit pack-argus-studio-162ec52d01).
 */
function callIsWholeArgument(text: string, at: number): boolean {
  const head = /^[A-Za-z_$][\w$]*\s*\(/.exec(text.slice(at));
  if (!head) return false;
  const openAt = at + head[0].length - 1;
  let depth = 0;
  let closeAt = -1;
  for (let i = openAt; i < text.length; i += 1) {
    const c = text[i];
    if (c === "(" || c === "{" || c === "[") depth += 1;
    else if (c === ")" || c === "}" || c === "]") {
      depth -= 1;
      if (depth === 0) {
        closeAt = i;
        break;
      }
    }
  }
  if (closeAt < 0) return false;
  let left = at - 1;
  while (left >= 0 && /\s/.test(text[left])) left -= 1;
  if (left < 0 || (text[left] !== "," && text[left] !== "(")) return false;
  let right = closeAt + 1;
  while (right < text.length && /\s/.test(text[right])) right += 1;
  return right < text.length && (text[right] === "," || text[right] === ")");
}

// curatorEnv's module specifier under any prefix (`@/lib/`, `~/`, `./`, `../lib/`, a nested alias) and with any
// script extension, so an alias form cannot hide an import (audit pack-argus-studio-0c559b6c9d).
const ENV_PATH = String.raw`["'\`](?:[^"'\`\s]*\/)?curatorEnv(?:\.(?:ts|tsx|js|jsx|mjs|cjs))?["'\`]`;
// An import or re-export from curatorEnv by name, after a default specifier too (`import env, { … }`).
const ENV_IMPORT = new RegExp(
  String.raw`\b(import|export)\s*(?:type\b\s*)?(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*${ENV_PATH};?`,
  "g",
);
// Audit pack-argus-studio-24008cbd63: forms that hand on every export unnamed, so no alias check can see them:
// `export * (as ns) from` curatorEnv (a barrel) and a dynamic `import(…curatorEnv…)`. Audit packs
// pack-argus-studio-d17918ce32, pack-argus-studio-21eb164460: a namespace import (`import * as env`, after a
// default specifier too) hands them on as well, and `const { devMode: d } = env` has no `.devMode` to find.
// Audit pack-argus-studio-c3b2ed7425: a CommonJS `require(…curatorEnv…)` hands them all on too.
const ENV_UNNAMED = new RegExp(
  String.raw`\bexport\s*\*\s*(?:as\s+[\w$]+\s*)?from\s*${ENV_PATH}|\b(?:import|require)\s*\(\s*${ENV_PATH}|\bimport\s+(?:[\w$]+\s*,\s*)?\*\s*as\s+[\w$]+\s+from\s*${ENV_PATH}`,
  "g",
);
// Audit pack-argus-studio-d3665793ce: a default import (`import env from "…/curatorEnv"`, with or without a
// `{…}` or `* as` after the name) hands every export over on that binding. `const { devMode: d } = env` and
// `env["devMode"]()` have neither `.devMode` nor `devMode(` for the other scans. `import type` is erased.
const ENV_DEFAULT = new RegExp(
  String.raw`\bimport\s+(?!type\b)([A-Za-z_$][\w$]*)\s*(?:,\s*(?:\{[^}]*\}|\*\s*as\s+[A-Za-z_$][\w$]*))?\s*from\s*${ENV_PATH}`,
  "g",
);

/**
 * The index of each `devMode(` call in a file or line, however it is spaced (`devMode ()`, `devMode(` with its `)` on the
 * next line); a member (`cfg.devMode()`) is not curatorEnv's accessor.
 */
export function devModeCalls(text: string): number[] {
  return [...text.matchAll(/(?<![\w$.])devMode\s*\(/g)].map((m) => m.index);
}

/**
 * Where a source uses curatorEnv's `devMode` other than by calling it: an alias in its import
 * (`devMode as d`), or a bare reference (`const d = devMode`, `useX(devMode)`) that a later call
 * could reach. Each is `line` (1-based); the import itself is not a use.
 */
export function devModeReferences(text: string): number[] {
  const lineAt = (i: number) => text.slice(0, i).split("\n").length;
  const found = [...text.matchAll(ENV_UNNAMED)].map((m) => lineAt(m.index));
  let imports = false;
  for (const m of text.matchAll(ENV_IMPORT)) {
    if (!/\bdevMode\b/.test(m[2])) continue;
    imports = true;
    // A re-export hands the accessor on under any name; an import may not rename it.
    if (m[1] === "export" || /\bdevMode\s+as\b/.test(m[2])) found.push(lineAt(m.index));
  }
  // Blank the imports so the default binding's own name in `import env from …` is not a use of it.
  const withoutDefaultImports = text.replace(ENV_DEFAULT, (imp) => imp.replace(/[^\n]/g, " "));
  ENV_DEFAULT.lastIndex = 0;
  for (const m of text.matchAll(ENV_DEFAULT)) {
    const line = lineAt(m.index);
    if (found.includes(line)) continue;
    if (defaultBindingReachesDevMode(withoutDefaultImports, m[1])) found.push(line);
  }
  if (!imports) return found;
  // Blank the imports (keeping their newlines) so their specifiers are not read as references.
  const body = text.replace(ENV_IMPORT, (imp) => imp.replace(/[^\n]/g, " "));
  for (const m of body.matchAll(/(?<![\w$.])devMode\b(?!\s*\()/g)) found.push(lineAt(m.index));
  return found;
}

/**
 * True when `name`, a default import of curatorEnv, is used as anything but `name.someOtherExport`:
 * a destructure, a pass of the module, `name.devMode`, or `name["devMode"]` (audit pack-argus-studio-d3665793ce).
 */
function defaultBindingReachesDevMode(body: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  for (const m of body.matchAll(new RegExp(String.raw`(?<![\w$.])${escaped}\b`, "g"))) {
    const after = body.slice(m.index + name.length);
    const member = /^\s*(?:\??\.)\s*([A-Za-z_$][\w$]*)/.exec(after);
    if (member) {
      if (member[1] === "devMode") return true;
      continue;
    }
    const computed = /^\s*(?:\?\.)?\s*\[\s*(['"`])([^'"`]*)\1\s*\]/.exec(after);
    if (computed) {
      if (computed[2] === "devMode") return true;
      continue;
    }
    return true;
  }
  return false;
}

/** Each service of a compose file (comments already dropped), by name: the text of its block. */
function composeServices(text: string): Record<string, string> {
  const lines = text.split("\n").map((line) => line.trimEnd());
  const start = lines.indexOf("services:");
  const out: Record<string, string> = {};
  let name: string | null = null;
  for (const line of lines.slice(start + 1)) {
    if (/^\S/.test(line)) break; // the next top-level key (volumes:)
    const header = /^ {2}([\w-]+):$/.exec(line);
    if (header) {
      name = header[1];
      out[name] = "";
    } else if (name) out[name] += `${line}\n`;
  }
  return out;
}

/**
 * `${{ … }}` expressions inside a workflow's scripts that are not one of the fixed `github` values. Actions
 * pastes an expression into the script before it runs, so a step output, an input or event text there runs
 * as code: such a value goes through `env:` and is read as `"$NAME"`. A script is the value of a `run:` key
 * (shell) or a `script:` key (`actions/github-script`'s JavaScript), in any scalar form: a block (`|`, `>`),
 * or a plain or quoted scalar continued on more-indented lines. Returns each as `line: expression`.
 */
export function runExpressions(yaml: string): string[] {
  const fixed = /^(github\.(repository|run_id|run_number|sha|server_url|workspace))$/;
  const found: string[] = [];
  let script: number | null = null; // the column of the `run:` or `script:` key whose value we are in
  yaml.split("\n").forEach((line, i) => {
    const indent = line.length - line.trimStart().length;
    // A line indented past the key is part of its value, whatever the scalar's form; a sibling key ends it.
    if (script !== null && line.trim() && indent <= script) script = null;
    const key = /^(\s*(?:-\s+)?)(?:run|script):(?:\s+(.*))?$/.exec(line);
    const text = script !== null ? line : key ? (key[2] ?? "") : "";
    if (key && script === null) script = key[1].length;
    for (const m of text.matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)) {
      if (!fixed.test(m[1])) found.push(`${i + 1}: ${m[1]}`);
    }
  });
  return found;
}

describe("repo rules", () => {
  it("runs the repo-root rules in CI", () => {
    if (process.env.CI) expect(hasRepo).toBe(true);
  });

  it.skipIf(!hasRepo)("the release image takes no build-time configuration", () => {
    const release = code(read(join(repo, ".github/workflows/release.yml")));
    expect(release).toMatch(/docker\/build-push-action/);
    expect(release).not.toMatch(/build-args\s*:/);
    // An ARG is how a build-arg would reach the bundle, so the Dockerfile has none.
    expect(code(read(join(frontend, "Dockerfile")))).not.toMatch(/^\s*ARG\b/im);
  });

  it.skipIf(!hasRepo)("only compose.train.yaml arms live training", () => {
    const composes = readdirSync(repo).filter((f) => /^compose.*\.ya?ml$/.test(f));
    expect(composes).toContain("compose.train.yaml");
    const arms = (text: string) => /ARGUS_FORGE_READONLY\s*[=:]\s*["']?0|argus-forge:[^\s"']*-train/.test(code(text));
    expect(composes.filter((f) => arms(read(join(repo, f))))).toEqual(["compose.train.yaml"]);
    // The example env must not arm it either: compose reads .env for every stack.
    expect(arms(read(join(repo, ".env.example")))).toBe(false);
  });

  it.skipIf(!hasRepo)("the example env keeps PROOF_DEVMODE=0 active by default", () => {
    expect(code(read(join(repo, ".env.example")))).toMatch(/^PROOF_DEVMODE=0$/m);
  });

  it.skipIf(!hasRepo)("no workflow pastes a step output, input or event text into a script", () => {
    const dir = join(repo, ".github/workflows");
    const pasted = readdirSync(dir).flatMap((f) => runExpressions(read(join(dir, f))).map((e) => `${f}:${e}`));
    expect(pasted).toEqual([]);
  });

  it.skipIf(!hasRepo)("a tag deploys to production only after CI passed on its commit", () => {
    // A v* tag is pushed by hand and pages-deploy sends it straight to production, so the deploy job checks
    // ci.yml's runs for the tagged commit before it checks anything out (audit pack 26883b950b).
    const deploy = code(read(join(repo, ".github/workflows/deploy-demo.yml")));
    const gate = deploy.indexOf("actions/workflows/ci.yml/runs?head_sha=$SHA");
    expect(gate).toBeGreaterThan(-1);
    expect(deploy.slice(deploy.lastIndexOf("- name:", gate), gate)).toMatch(
      /if:[^\n]*startsWith\(github\.ref, 'refs\/tags\/'\)[\s\S]*SHA: \$\{\{ github\.sha \}\}/,
    );
    expect(gate).toBeLessThan(deploy.indexOf("actions/checkout@"));
    // Before the checkout the job's default working directory (frontend) doesn't exist, and a step that inherits it
    // can't start: the v0.7.0 tag's deploy failed that way. The gate, and any other run step before the checkout,
    // runs in the workspace.
    const preCheckout = deploy.slice(deploy.indexOf("steps:"), deploy.indexOf("actions/checkout@"));
    const runSteps = preCheckout.split(/\n\s*- /).filter((step) => /^\s*run:/m.test(step));
    expect(runSteps.length).toBeGreaterThan(0);
    for (const step of runSteps) expect(step).toMatch(/^\s*working-directory: \.\s*$/m);
    expect(deploy).toMatch(/^\s*actions: read\b/m);
  });

  it.skipIf(!hasRepo)("no workflow layers compose.train.yaml", () => {
    const dir = join(repo, ".github/workflows");
    const users = readdirSync(dir).filter((f) => code(read(join(dir, f))).includes("compose.train"));
    expect(users).toEqual([]);
  });

  it.skipIf(!hasRepo)("the pinned lens refuses /admin/unload without a token", () => {
    // Lens before 0.18 leaves POST /admin/unload open when ARGUS_ADMIN_TOKEN is unset, so anyone who reaches a
    // published lens can unload its model (audit pack-argus-studio-82467a8f9d). Compose, .env.example and the
    // README's tag table name one tag, and it is 0.18 or newer.
    const tags = [
      /argus-lens:\$\{LENS_TAG:-([\d.]+)\}/.exec(code(read(join(repo, "compose.yaml"))))?.[1],
      /^LENS_TAG=([\d.]+)$/m.exec(code(read(join(repo, ".env.example"))))?.[1],
      /^\| argus-lens \| `LENS_TAG` \| `([\d.]+)` \|$/m.exec(read(join(repo, "README.md")))?.[1],
    ];
    expect(new Set(tags).size).toBe(1);
    const [major, minor] = (tags[0] ?? "0.0").split(".").map(Number);
    expect(major > 0 || minor >= 18, `LENS_TAG ${tags[0]}`).toBe(true);
  });

  it.skipIf(!hasRepo)("every Argus service container carries the suite directory labels", () => {
    // argus-iris's node agents build the suite directory from these labels (argus-cortex#212). A service this
    // stack runs without them never appears in it. `argus.port` is the container port, and ARGUS_PEER repeats
    // the peer name for the process, which cannot read its own labels.
    const expected: Record<string, [peer: string, service: string, port: string]> = {
      "argus-lens": ["lens", "argus-lens", "8100"],
      "argus-curator": ["curator", "argus-curator", "8101"],
      "argus-quarry-server": ["quarry", "argus-quarry", "8102"],
      "argus-forge": ["forge", "argus-forge", "8103"],
      "argus-proof": ["proof", "argus-proof", "8104"],
      "argus-atlas": ["atlas", "argus-atlas", "8105"],
      "argus-darkroom": ["darkroom", "argus-darkroom", "8106"],
      "argus-survey": ["survey", "argus-survey", "8107"],
      "argus-mask": ["mask", "argus-mask", "8109"],
      "argus-puppet": ["puppet", "argus-puppet", "8220"],
    };
    // Not labelled, each for a reason: this UI and sightline (UIs), the upstream NudeNet image and Ollama
    // (third-party), and the two run-to-completion jobs.
    const unlabelled = ["frontend", "argus-sightline", "nudenet", "ollama", "ollama-pull", "argus-quarry"];

    const blocks = composeServices(code(read(join(repo, "compose.yaml"))));
    // A new service must be put in one list or the other.
    expect(Object.keys(blocks).sort()).toEqual([...Object.keys(expected), ...unlabelled].sort());
    for (const name of unlabelled) expect(blocks[name], name).not.toMatch(/argus\.peer|ARGUS_PEER/);
    for (const [name, [peer, service, port]] of Object.entries(expected)) {
      const block = blocks[name];
      expect(block, name).toMatch(/^ {4}labels:$/m);
      expect(block, name).toContain(`\n      argus.peer: ${peer}\n`);
      expect(block, name).toContain(`\n      argus.service: ${service}\n`);
      expect(block, name).toContain("\n      argus.health: /health\n");
      expect(block, name).toContain(`\n      argus.port: "${port}"\n`);
      // The label names the port the container listens on, which is the target of its published port.
      expect(block, name).toMatch(new RegExp(`^ {6}- "\\$\\{[^"]*\\}:${port}"$`, "m"));
      expect(block, name).toMatch(new RegExp(`^ {6}(- ARGUS_PEER=${peer}|ARGUS_PEER: ${peer})$`, "m"));
    }
    // The overrides layer onto those services and must not rename one.
    for (const file of ["compose.gpu.yaml", "compose.train.yaml", "compose.build.yaml"]) {
      expect(code(read(join(repo, file))), file).not.toMatch(/argus\.peer|ARGUS_PEER/);
    }
  });

  it.skipIf(!hasRepo)("every port compose publishes binds to loopback unless an operator opens it", () => {
    // None of the backends authenticates, and the UIs carry their dev-mode and live controls, so each port is
    // `${NAME_PUBLISH:-127.0.0.1:…}:<container port>`: an operator opens one by naming an address (ADR 0014; audit
    // pack-argus-studio-e147ac99cd found the frontend on every interface).
    const published = Object.entries(composeServices(code(read(join(repo, "compose.yaml"))))).flatMap(([name, block]) => {
      // Comment lines are blank once code() drops them, so a list may hold blank lines.
      const ports = /^ {4}ports:\n((?:(?: {6}- .*)?\n)+)/m.exec(block);
      const entries = ports ? ports[1].split("\n").filter((line) => line.trim()) : [];
      return entries.map((line) => `${name}: ${line.trim()}`);
    });
    expect(published.map((p) => p.split(":")[0])).toEqual(expect.arrayContaining(["frontend", "argus-lens", "argus-proof"]));
    expect(published.filter((p) => !/: - "\$\{[A-Z_]+_PUBLISH:-127\.0\.0\.1:[^"]*\}:\d+"$/.test(p))).toEqual([]);
  });

  it.skipIf(!hasRepo)("no doc says to make the GPU lock directory world-writable", () => {
    // Any local account could plant the lock or hold it in a 1777 directory; it is made for the argus group (gid
    // 8120) only (audit pack-argus-studio-8c83e0eab8). CHANGELOG.md's released sections are history and stay as written.
    const docs = [...readdirSync(repo).filter((f) => /^compose.*\.ya?ml$/.test(f)), ".env.example", "README.md"];
    expect(docs.filter((f) => /-m\s*0?1777\b/.test(read(join(repo, f))))).toEqual([]);
    // /run/argus-gpu (argus-cortex ADR-0014): made at boot by tmpfiles.d, for the argus group only.
    const compose = read(join(repo, "compose.yaml"));
    expect(compose).toContain("d /run/argus-gpu 2770 root argus -");
    expect(compose).toContain("install -d -m 2770 -o root -g argus /run/argus-gpu");
    expect(compose).not.toContain("/tmp/argus-gpu");
  });

  it.skipIf(!hasRepo)("the wire-drift PR lists schema files from the index, after staging", () => {
    // `git diff` without --cached skips untracked files, so a schema wire:pull adds for the first time went
    // unnamed in the PR body (audit pack-argus-studio-7a89140ab1).
    const drift = code(read(join(repo, ".github/workflows/wire-drift.yml")));
    const changed = drift.indexOf("changed=$(git diff");
    expect(changed).toBeGreaterThan(-1);
    expect(drift.slice(changed, drift.indexOf("\n", changed))).toContain("git diff --cached --name-only");
    const add = drift.indexOf("git add schema src/lib/generated");
    expect(add).toBeGreaterThan(-1);
    expect(add).toBeLessThan(changed);
  });

  it.skipIf(!hasRepo)("wire-drift keeps DOCS_OPSEC_DENYLIST out of pulled-schema checks and reports pull failures", () => {
    const drift = code(read(join(repo, ".github/workflows/wire-drift.yml")));
    expect(drift).not.toContain("DOCS_OPSEC_DENYLIST:");
    expect(drift).toContain("DOCS_OPSEC_DENYLIST_OPTIONAL:");
    expect(drift).toMatch(/- id: pull[\s\S]*?continue-on-error: true/);
    expect(drift).toMatch(/- id: check\s*\n\s*if:[^\n]*steps\.pull\.outcome == 'success'/);
    expect(drift).toMatch(/- id: pr\s*\n\s*if:[^\n]*steps\.pull\.outcome == 'success'/);
    expect(drift).toMatch(/if:[^\n]*steps\.pull\.outcome == 'failure' \|\| steps\.check\.outcome == 'failure'/);
  });

  it("next.config.ts pins no headers, so the CSP stays per request", () => {
    // A static header cannot carry a per-request nonce (src/proxy.ts sets the policy).
    const config = read(join(frontend, "next.config.ts"));
    expect(config).not.toMatch(/\bheaders\s*[:(]/);
    expect(config).not.toMatch(/content-security-policy/i);
  });

  it("dev mode reaches nothing but the policy list", () => {
    // DEVMODE's whole reach in the browser is which SingGuard policies are
    // offered. Deleting is the servers' call (their /health), and nothing else
    // (viewing, move, bakes, fetches, NSFW blur) may read the flag.
    const files = sources(join(frontend, "src"));
    const rel = (path: string) => path.slice(frontend.length + 1);

    const flagReaders = files.filter((f) => /\.devMode\b/.test(read(f))).map(rel);
    expect(flagReaders).toEqual(["src/lib/curatorEnv.ts"]);

    const stray: string[] = [];
    let uses = 0;
    for (const file of files) {
      if (rel(file) === "src/lib/curatorEnv.ts") continue;
      const text = read(file);
      // Each call on its own: every devMode() must be a direct argument of offeredPolicies(…), however it is wrapped.
      for (const at of devModeCalls(text)) {
        uses += 1;
        if (enclosingCall(text, at) !== "offeredPolicies") stray.push(`${rel(file)}:${text.slice(0, at).split("\n").length}`);
      }
    }
    expect(stray).toEqual([]);
    expect(uses).toBeGreaterThan(0);
    // Nor may the accessor be aliased or passed along, which would hide the calls from the scan above.
    const references = files
      .filter((file) => rel(file) !== "src/lib/curatorEnv.ts")
      .flatMap((file) => devModeReferences(read(file)).map((line) => `${rel(file)}:${line}`));
    expect(references).toEqual([]);
  });
});

// Audit pack-argus-studio-5e82b06f27: a second devMode() on an allowed line is checked on its own.
describe("enclosingCall", () => {
  const at = (line: string, n = 0) => [...line.matchAll(/devMode\(\)/g)][n].index;
  it("names the call a devMode() is a direct argument of", () => {
    expect(enclosingCall("offeredPolicies(a, { b }, devMode())", at("offeredPolicies(a, { b }, devMode())"))).toBe("offeredPolicies");
    const line = "{offeredPolicies(p, c, devMode()).map(render)} <Img blur={nsfwBlur(devMode())} />";
    expect(enclosingCall(line, at(line, 0))).toBe("offeredPolicies");
    expect(enclosingCall(line, at(line, 1))).toBe("nsfwBlur");
    expect(enclosingCall("offeredPolicies(wrap(devMode()))", at("offeredPolicies(wrap(devMode()))"))).toBe("wrap");
    expect(enclosingCall("const x = devMode();", at("const x = devMode();"))).toBeNull();
  });

  // Audit pack-argus-studio-941ae39724: a literal argument is not a direct one.
  it("gives null inside an object or array literal argument", () => {
    for (const line of ["offeredPolicies(p, { blur: devMode() })", "offeredPolicies(p, [devMode()])", "offeredPolicies(p, { a: [devMode()] })"]) {
      expect(enclosingCall(line, at(line)), line).toBeNull();
    }
    const after = "offeredPolicies(p, { a: [1] }, [2], devMode())";
    expect(enclosingCall(after, at(after))).toBe("offeredPolicies");
    // Audit pack-argus-studio-12ec712342: a call wrapped one argument per line, as Prettier writes a long one.
    const wrapped = "const offered = offeredPolicies(\n  policies,\n  choice,\n  devMode(),\n);";
    expect(enclosingCall(wrapped, at(wrapped))).toBe("offeredPolicies");
    const stray = "offeredPolicies(p, c, x);\nnsfwBlur(\n  devMode(),\n);";
    expect(enclosingCall(stray, at(stray))).toBe("nsfwBlur");
    expect(enclosingCall("function f() {\n  return devMode();\n}", at("function f() {\n  return devMode();\n}"))).toBeNull();
  });

  // Audit pack-argus-studio-162ec52d01: a larger expression in the same argument slot is not the call itself.
  it("gives null when devMode() is only part of the argument", () => {
    for (const line of [
      "offeredPolicies(p, c, blur = devMode())",
      "offeredPolicies(p, c, devMode() && nsfwBlur(true))",
      "offeredPolicies(p, c, devMode() ? x : setBlur(false))",
    ]) {
      expect(enclosingCall(line, at(line)), line).toBeNull();
    }
    const stillWhole = "offeredPolicies(p, c, devMode(), x)";
    expect(enclosingCall(stillWhole, at(stillWhole))).toBe("offeredPolicies");
  });
});

describe("sources", () => {
  // Audit pack-argus-studio-3d02db1960: component tests are tests too.
  it("leaves every kind of test file out", () => {
    const names = ["a.ts", "a.tsx", "a.test.ts", "a.test.tsx", "a.spec.ts", "a.spec.tsx", "a.css", "latest.ts"];
    expect(names.filter(isSource)).toEqual(["a.ts", "a.tsx", "latest.ts"]);
  });
});

describe("devModeReferences", () => {
  const imp = 'import { devMode } from "@/lib/curatorEnv";\n';
  it("passes a file that only calls devMode, or does not import it", () => {
    expect(devModeReferences(`${imp}offeredPolicies(p, c, devMode());`)).toEqual([]);
    expect(devModeReferences("function f(devMode: boolean) { if (devMode) return; }")).toEqual([]);
    expect(devModeReferences(`${imp}cfg.devMode;`)).toEqual([]);
  });

  it("finds an alias or a bare reference that could be called later", () => {
    expect(devModeReferences(`${imp}const d = devMode;\nd();`)).toEqual([2]);
    expect(devModeReferences(`${imp}useX(devMode);`)).toEqual([2]);
    // Shorthand passes the accessor itself; a file importing devMode has no other use for the name.
    expect(devModeReferences(`${imp}const o = { devMode };`)).toEqual([2]);
    expect(devModeReferences('import { devMode as d } from "@/lib/curatorEnv";\nd();')).toEqual([1]);
    expect(devModeReferences('import {\n  lensUrl,\n  devMode,\n} from "@/lib/curatorEnv";\nconst x = devMode;')).toEqual([5]);
  });

  // Audit pack-argus-studio-24ce25779b: a relative import or a re-export reaches the same accessor.
  it("reads relative imports and re-exports of curatorEnv", () => {
    expect(devModeReferences('import { devMode as d } from "./curatorEnv";\nnsfwBlur(d());')).toEqual([1]);
    expect(devModeReferences('import { devMode as d } from "../../lib/curatorEnv";\nd();')).toEqual([1]);
    expect(devModeReferences('import { devMode } from "../lib/curatorEnv";\nconst x = devMode;')).toEqual([2]);
    expect(devModeReferences('export { devMode as dm } from "@/lib/curatorEnv";')).toEqual([1]);
    expect(devModeReferences('export { devMode } from "./curatorEnv";')).toEqual([1]);
    expect(devModeReferences('import { devMode } from "./curatorEnv";\nofferedPolicies(p, c, devMode());')).toEqual([]);
    expect(devModeReferences('import { devMode } from "./otherEnv";\nconst x = devMode;')).toEqual([]);
  });

  // Audit pack-argus-studio-24008cbd63: a default specifier, a barrel or a dynamic import hid the accessor.
  it("sees the accessor past a default import, a star re-export or a dynamic import", () => {
    expect(devModeReferences('import env, { devMode as d } from "@/lib/curatorEnv";\nnsfwBlur(d());')).toEqual([1]);
    expect(devModeReferences('import env, { devMode } from "./curatorEnv";\nconst x = devMode;')).toEqual([2]);
    expect(devModeReferences('import type { Cfg } from "./curatorEnv";')).toEqual([]);
    expect(devModeReferences('export * from "./curatorEnv";')).toEqual([1]);
    expect(devModeReferences('export * as env from "@/lib/curatorEnv";')).toEqual([1]);
    expect(devModeReferences('const x = 1;\nconst { devMode: d } = await import("@/lib/curatorEnv");')).toEqual([2]);
    expect(devModeReferences('export * from "./otherEnv";\nconst m = import("./other");')).toEqual([]);
  });

  // Audit packs pack-argus-studio-d17918ce32, pack-argus-studio-21eb164460: a namespace import hid it too.
  it("sees the accessor past a namespace import", () => {
    expect(devModeReferences('import * as env from "./curatorEnv";\nconst { devMode: d } = env;\nnsfwBlur(d());')).toEqual([1]);
    expect(devModeReferences('import * as env from "@/lib/curatorEnv";\nnsfwBlur(env["devMode"]());')).toEqual([1]);
    expect(devModeReferences('import cfg, * as env from "../lib/curatorEnv";')).toEqual([1]);
    expect(devModeReferences('import * as other from "./otherEnv";\nconst { devMode: d } = other;')).toEqual([]);
  });

  // Audit packs pack-argus-studio-c3b2ed7425, pack-argus-studio-0c559b6c9d: require() and other specifier forms.
  it("sees the accessor through require() and any alias, nesting or extension", () => {
    expect(devModeReferences('const { devMode: d } = require("@/lib/curatorEnv");\nnsfwBlur(d());')).toEqual([1]);
    expect(devModeReferences("const env = require ( './curatorEnv.js' );")).toEqual([1]);
    expect(devModeReferences('import { devMode as d } from "~/lib/curatorEnv";')).toEqual([1]);
    expect(devModeReferences('import { devMode as d } from "@/lib/x/curatorEnv.tsx";')).toEqual([1]);
    expect(devModeReferences('import { devMode } from "./curatorEnv.mjs";\nconst x = devMode;')).toEqual([2]);
    expect(devModeReferences('export * from "@/lib/curatorEnv.js";')).toEqual([1]);
    expect(devModeReferences('const o = require("./otherEnv");\nimport { devMode as d } from "./curatorEnvX";')).toEqual([]);
  });

  // Audit pack-argus-studio-d3665793ce: a bare default import hid the accessor.
  it("sees devMode taken off a default import", () => {
    expect(devModeReferences('import env from "./curatorEnv";\nconst { devMode: d } = env;\nnsfwBlur(d());')).toEqual([1]);
    expect(devModeReferences('import env from "@/lib/curatorEnv";\nnsfwBlur(env["devMode"]());')).toEqual([1]);
    expect(devModeReferences("import env from './curatorEnv';\nnsfwBlur(env['devMode']());")).toEqual([1]);
    expect(devModeReferences('import env, { lensUrl } from "./curatorEnv";\nconst { devMode: d } = env;')).toEqual([1]);
    expect(devModeReferences('import env from "./curatorEnv";\nenv.devMode();')).toEqual([1]);
    expect(devModeReferences('import env from "./curatorEnv";\nuseX(env);')).toEqual([1]);
    expect(devModeReferences('import env from "./curatorEnv";\nenv.lensUrl();\nenv["lensUrl"]();')).toEqual([]);
    expect(devModeReferences('import env from "./otherEnv";\nconst { devMode: d } = env;')).toEqual([]);
    expect(devModeReferences('import type Env from "./curatorEnv";')).toEqual([]);
  });
});

// Audit pack-argus-studio-07a120eaef: a spaced call is still a call, so the stray-call scan must see it.
describe("devModeCalls", () => {
  it("finds a call however it is spaced, and not a member's", () => {
    expect(devModeCalls("nsfwBlur(devMode ())")).toEqual([9]);
    expect(devModeCalls("nsfwBlur(devMode( ))")).toEqual([9]);
    expect(devModeCalls("nsfwBlur(devMode(")).toEqual([9]);
    expect(devModeCalls("offeredPolicies(p, c, devMode())")).toEqual([22]);
    expect(devModeCalls("cfg.devMode() + mydevMode()")).toEqual([]);
    expect(enclosingCall("nsfwBlur(devMode ())", devModeCalls("nsfwBlur(devMode ())")[0])).toBe("nsfwBlur");
  });
});

describe("runExpressions", () => {
  it("finds an output, input or event value in a block script, however it is spaced", () => {
    const yaml = [
      "    steps:",
      "      - name: x",
      "        run: |",
      '          for n in ${{ steps.v.outputs.names }}; do',
      '            gh api "repos/${{ github.repository }}/issues"',
      '            echo "${{inputs.title}}"',
      "          done",
      "        env:",
      "          NAMES: ${{ steps.v.outputs.names }}",
      "      - run: echo ${{ github.event.issue.title }}",
      "      - run: >-",
      "          echo ${{ github.head_ref }}",
      "      - uses: a/b@c",
      "        with:",
      "          x: ${{ steps.v.outputs.names }}",
    ].join("\n");
    expect(runExpressions(yaml)).toEqual([
      "4: steps.v.outputs.names",
      "6: inputs.title",
      "10: github.event.issue.title",
      "12: github.head_ref",
    ]);
  });

  it("reads a plain or quoted scalar continued on the next lines, and github-script's script", () => {
    const yaml = [
      "      - run: echo start",
      "          ${{ github.event.issue.title }}",
      '      - run: "echo one',
      '          ${{ inputs.two }}"',
      "      - uses: actions/github-script@v7",
      "        with:",
      "          script: |",
      "            const t = '${{ github.event.comment.body }}';",
      "            github.rest.issues.get({ owner: '${{ github.repository }}' });",
      "          github-token: ${{ secrets.T }}",
      "      - uses: actions/github-script@v7",
      "        with:",
      "          script: core.info('${{ steps.x.outputs.y }}')",
      "      - name: after",
      "        env:",
      "          OK: ${{ steps.x.outputs.y }}",
    ].join("\n");
    expect(runExpressions(yaml)).toEqual([
      "2: github.event.issue.title",
      "4: inputs.two",
      "8: github.event.comment.body",
      "13: steps.x.outputs.y",
    ]);
  });
});
