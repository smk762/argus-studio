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
 * Brackets inside strings, templates, comments and regex literals are not counted, so `f(g(")", devMode()))`
 * is "g" rather than "f" (audit pack-argus-studio-d5f354c006). A regex after a keyword or a spread counts
 * too (`return /)/`, `.../)/`): whitespace or a comment before the slash is not part of the keyword.
 */
export function enclosingCall(text: string, at: number): string | null {
  const literal = literalMask(text);
  if (!callIsWholeArgument(text, at, literal)) return null;
  let depth = 0;
  for (let j = at - 1; j >= 0; j -= 1) {
    if (literal[j]) continue;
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
 * 1 where `text[i]` is a comment (not a token). 2 where it is a string, template text, or regex, a primary
 * expression, so a following slash is division. Either value is outside the code `enclosingCall` counts.
 */
function literalMask(text: string): Uint8Array {
  const mask = new Uint8Array(text.length);
  scanCode(text, mask, 0, text.length, false);
  return mask;
}

function scanCode(text: string, mask: Uint8Array, i: number, end: number, stopOnBrace: boolean): number {
  let brace = 0;
  while (i < end) {
    const c = text[i];
    if (c === "/" && text[i + 1] === "/") {
      const start = i;
      i += 2;
      while (i < end && text[i] !== "\n") i += 1;
      mask.fill(1, start, i);
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      const start = i;
      i += 2;
      while (i + 1 < end && !(text[i] === "*" && text[i + 1] === "/")) i += 1;
      i = Math.min(end, i + 2);
      mask.fill(1, start, i);
      continue;
    }
    if (c === "'" || c === '"') {
      i = scanQuoted(text, mask, i, end, c);
      continue;
    }
    if (c === "`") {
      i = scanTemplate(text, mask, i, end);
      continue;
    }
    if (c === "/" && regexCanStart(text, i, mask)) {
      i = scanRegex(text, mask, i, end);
      continue;
    }
    if (c === "{") brace += 1;
    else if (c === "}") {
      if (brace === 0 && stopOnBrace) return i;
      if (brace > 0) brace -= 1;
    }
    i += 1;
  }
  return i;
}

function scanQuoted(text: string, mask: Uint8Array, i: number, end: number, q: string): number {
  const start = i;
  i += 1;
  while (i < end) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === q || text[i] === "\n") {
      if (text[i] === q) i += 1;
      break;
    }
    i += 1;
  }
  mask.fill(2, start, i);
  return i;
}

function scanTemplate(text: string, mask: Uint8Array, i: number, end: number): number {
  mask[i] = 2;
  i += 1;
  while (i < end) {
    if (text[i] === "\\") {
      mask[i] = 2;
      if (i + 1 < end) mask[i + 1] = 2;
      i += 2;
      continue;
    }
    if (text[i] === "`") {
      mask[i] = 2;
      return i + 1;
    }
    if (text[i] === "$" && text[i + 1] === "{") {
      mask[i] = 2;
      mask[i + 1] = 2;
      i = scanCode(text, mask, i + 2, end, true);
      if (i < end && text[i] === "}") {
        mask[i] = 2;
        i += 1;
      }
      continue;
    }
    mask[i] = 2;
    i += 1;
  }
  return i;
}

function scanRegex(text: string, mask: Uint8Array, i: number, end: number): number {
  const start = i;
  i += 1;
  let cls = false;
  while (i < end) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (text[i] === "[") cls = true;
    else if (text[i] === "]") cls = false;
    else if (text[i] === "/" && !cls) {
      i += 1;
      break;
    } else if (text[i] === "\n") break;
    i += 1;
  }
  mask.fill(2, start, i);
  return i;
}

function regexCanStart(text: string, slashAt: number, mask: Uint8Array): boolean {
  let j = slashAt - 1;
  // Comments are not tokens. `return /* ) */ /re/` and `.../* ) */ /re/` are still regexes.
  while (j >= 0 && (/\s/.test(text[j]) || mask[j] === 1)) j -= 1;
  if (j < 0) return true;
  // `${/re/}` masks the `{`, which still starts an expression. Any other masked character is a string,
  // template, or regex, and the slash after that primary is division (`"x" / 2`, `/a/ / 2`).
  if (mask[j] === 2 && !(j > 0 && text[j] === "{" && text[j - 1] === "$")) return false;
  // `.../re/` spreads a regex. One dot is member access, and the slash after it is division.
  if (j >= 2 && text[j] === "." && text[j - 1] === "." && text[j - 2] === ".") return true;
  // `</b>` and `</>` close a JSX element: the slash is the tag's, not a regex's (audit pack-argus-studio-e6fa28b692).
  if (j === slashAt - 1 && text[j] === "<" && /^(?:[A-Za-z_$][\w$.:-]*\s*)?>/.test(text.slice(slashAt + 1))) return false;
  if ("(,=:!&|?{};[~+-*%^<>".includes(text[j])) return true;
  // Match the keyword itself. The token ends at `j`, so `return /re/` still matches, and `obj.return / 2` does not.
  return /(?:^|[^\w$.])(return|throw|case|else|do|typeof|void|delete|in|of|await|yield)$/.test(text.slice(0, j + 1));
}

/**
 * True when the call starting at `at` is one entire argument. The text back to the preceding `(` or `,`, and
 * the text after the call's matching `)`, is only whitespace (audit pack-argus-studio-162ec52d01).
 */
function callIsWholeArgument(text: string, at: number, literal: Uint8Array): boolean {
  const head = /^[A-Za-z_$][\w$]*\s*\(/.exec(text.slice(at));
  if (!head) return false;
  const openAt = at + head[0].length - 1;
  let depth = 0;
  let closeAt = -1;
  for (let i = openAt; i < text.length; i += 1) {
    if (literal[i]) continue;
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
  while (left >= 0 && (/\s/.test(text[left]) || literal[left])) left -= 1;
  if (left < 0 || (text[left] !== "," && text[left] !== "(")) return false;
  let right = closeAt + 1;
  while (right < text.length && (/\s/.test(text[right]) || literal[right])) right += 1;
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
  if (!name) return false;
  let from = 0;
  while (from <= body.length - name.length) {
    const at = body.indexOf(name, from);
    if (at < 0) return false;
    from = at + 1;
    const prev = at > 0 ? body[at - 1] : "";
    if (prev !== "" && /[\w$.]/.test(prev)) continue;
    const next = at + name.length < body.length ? body[at + name.length] : "";
    if (next !== "" && /\w/.test(next)) continue;
    const after = body.slice(at + name.length);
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

  it.skipIf(!hasRepo)("a tag or a manual run deploys only after CI passed on its commit", () => {
    // A v* tag is pushed by hand and pages-deploy sends it straight to production, so the deploy job checks
    // ci.yml's runs for the commit before it checks anything out (audit pack 26883b950b). A manual run deploys any
    // branch's head, so it takes the same check (audit pack-argus-studio-e00be71486): only a workflow_run, which
    // starts from a passed CI run, goes without.
    const deploy = code(read(join(repo, ".github/workflows/deploy-demo.yml")));
    const gate = deploy.indexOf("actions/workflows/ci.yml/runs?head_sha=$SHA");
    expect(gate).toBeGreaterThan(-1);
    expect(deploy.slice(deploy.lastIndexOf("- name:", gate), gate)).toMatch(
      /if: steps\.plan\.outputs\.go == 'true' && github\.event_name != 'workflow_run'\n[\s\S]*SHA: \$\{\{ github\.sha \}\}/,
    );
    // A tag still needs the push run CI makes for the merge on main, not a pull request's.
    expect(deploy).toContain("RUNS: ${{ startsWith(github.ref, 'refs/tags/') && '&event=push' || '' }}");
    expect(deploy.slice(gate, deploy.indexOf("\n", gate))).toContain("head_sha=$SHA$RUNS\"");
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

  it.skipIf(!hasRepo)("every release tag deploys in one concurrency group", () => {
    // Keyed on the ref, two tags ran side by side and the older could upload last (audit pack-argus-studio-2f31e98850).
    const deploy = code(read(join(repo, ".github/workflows/deploy-demo.yml")));
    expect(deploy).toMatch(
      /^\s*group: pages-\$\{\{ startsWith\(github\.ref, 'refs\/tags\/'\) && 'production' \|\| github\.ref \}\}$/m,
    );
    expect(deploy).toMatch(/^\s*cancel-in-progress: false$/m);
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

  it.skipIf(!hasRepo)("compose passes each renamed setting under its new name only, and .env may use either", () => {
    // An image from before its rename (argus-cortex ADR-0010) ignores the new name without a word, so a guard such
    // as a CORS list or the captioning fence would fall back to its default. So each default tag has its rename
    // (compose.yaml, RENAMED SETTINGS), and the old name stays on the host side alone.
    const renamedIn: Record<string, [number, number]> = {
      lens: [0, 20],
      quarry: [0, 7],
      forge: [0, 5],
      proof: [0, 11],
      atlas: [0, 7],
      survey: [0, 5],
    };
    const own = (service: string, ...names: string[]) =>
      names.map((n) => [`ARGUS_${service}_${n}`, `${service}_${n}`] as const);
    const lens = (...names: string[]) => names.map((n) => [`ARGUS_LENS_${n}`, `ARGUS_${n}`] as const);
    const pairs: Record<string, (readonly [string, string])[]> = {
      "argus-lens": [
        ...own("LENS", "CORS_ORIGINS", "TRUSTED_HOSTS", "SOURCE_PATH", "URL_ALLOWED_HOSTS", "URL_FETCH"),
        ...lens("BACKEND", "ALLOWED_BACKENDS", "IDLE_UNLOAD_S"),
        ...lens("OPENAI_COMPAT_BASE_URL", "OPENAI_COMPAT_MODEL", "OPENAI_COMPAT_API_KEY", "OPENAI_COMPAT_PROMPT"),
        ...lens("REFINE", "REFINE_MODEL", "REFINE_BASE_URL", "REFINE_API_KEY", "REFINE_VARIANTS"),
        ["ARGUS_LENS_WD14_MODEL_REPO", "WD14_MODEL_REPO"],
        ["ARGUS_LENS_WD14_MODEL_SHA256", "WD14_MODEL_SHA256"],
        ["ARGUS_LENS_WD14_TAGS_SHA256", "WD14_TAGS_SHA256"],
      ],
      "argus-quarry": [...own("QUARRY", "HOME", "MAX_GB"), ["ARGUS_QUARRY_USER_AGENT", "COMMONS_USER_AGENT"]],
      "argus-quarry-server": own("QUARRY", "HOME", "PD12M_DIR", "MEGALITH_DIR", "ALLOW_FETCH", "CORS_ORIGINS", "MAX_GB"),
      "argus-forge": own("FORGE", "CORS_ORIGINS"),
      "argus-proof": own("PROOF", "BACKEND", "MODELS_DIR", "NUDENET_URL"),
      "argus-atlas": own(
        "ATLAS",
        ...["JOBS_DIR", "DEM_DIR", "MODELS_DIR", "ALLOW_BAKE", "ALLOW_OSM", "OVERPASS_URL", "CORS_ORIGINS"],
      ),
      "argus-survey": own("SURVEY", "ALLOW_PROCESS", "CORS_ORIGINS"),
    };
    const blocks = composeServices(code(read(join(repo, "compose.yaml"))));
    const example = code(read(join(repo, ".env.example")));
    for (const [service, renamed] of Object.entries(pairs)) {
      const [, image, major, minor] = /argus-(\w+):\$\{[A-Z]+_TAG:-(\d+)\.(\d+)\./.exec(blocks[service])!;
      const [minMajor, minMinor] = renamedIn[image];
      expect(+major > minMajor || (+major === minMajor && +minor >= minMinor), `${service} default tag`).toBe(true);
      const env = Object.fromEntries(
        [...blocks[service].matchAll(/^ {6}(?:- )?([A-Z][A-Z0-9_]*)(?:=|: )(.*)$/gm)].map((m) => [m[1], m[2].trim()]),
      );
      for (const [name, old] of renamed) {
        expect(env[name], `${service} ${name}`).toBeDefined();
        expect(env[old], `${service} ${old}`).toBeUndefined();
        // A host-side value reads the new name, then the old; a fixed container path reads neither.
        if (env[name].includes("${")) expect(env[name]).toMatch(new RegExp(`^\\$\\{${name}:-\\$\\{${old}:-.*\\}\\}$`));
        if (env[name].includes("${")) expect(example, `.env.example ${old}`).not.toMatch(new RegExp(`^${old}=`, "m"));
      }
      // A new pair joins the table above: nothing else in the block falls back from a new name to an old one.
      const other = Object.entries(env).filter(([, value]) => /^\$\{(ARGUS_[A-Z0-9_]+):-\$\{/.test(value));
      const known = new Set([...renamed.flat(), "ARGUS_LENS_API_TOKEN", "COMFYUI_BASE_URL"]);
      expect(other.map(([name]) => name).filter((name) => !known.has(name)), service).toEqual([]);
    }
  });

  it.skipIf(!hasRepo)("curator gets only its new setting names, on paths its user can reach", () => {
    // Its default tag has the rename, and 0.29 logs a warning for an old name it is given. .env may still use the old one.
    const block = composeServices(code(read(join(repo, "compose.yaml"))))["argus-curator"];
    const [major, minor] = /argus-curator:\$\{CURATOR_TAG:-(\d+)\.(\d+)/.exec(block)!.slice(1).map(Number);
    expect(major > 0 || minor >= 29).toBe(true);
    expect(block).not.toMatch(/^ {6}- CURATOR_/m);
    expect(block).toContain("- ARGUS_CURATOR_SCAN_ROOT=/data/images\n");
    expect(block).toContain("- ARGUS_CURATOR_EXPORT_ROOT=/data/out\n");
    expect(block).toContain("- ARGUS_CURATOR_CORS_ORIGINS=${ARGUS_CURATOR_CORS_ORIGINS:-${CURATOR_CORS_ORIGINS:-http://localhost:3000}}\n");
    expect(block).toContain(
      "- ARGUS_CURATOR_TRUSTED_HOSTS=argus-curator,${ARGUS_CURATOR_TRUSTED_HOSTS:-${CURATOR_TRUSTED_HOSTS:-}}\n",
    );
    // `-`, not `:-`: an empty value keeps curator's deletes off whatever DEVMODE says.
    expect(block).toContain(
      "- ARGUS_CURATOR_DEVMODE=${ARGUS_CURATOR_DEVMODE-${CURATOR_DEVMODE-${ARGUS_DEVMODE-${DEVMODE:-}}}}\n",
    );
    // The image runs as uid 1000, which cannot enter /root: a cache there stops curator at start.
    expect(block).not.toContain("/root");
  });

  it.skipIf(!hasRepo)("the suite file stays out of forge, survey and quarry, and the trainer's cache is its user's", () => {
    // /etc/argus/suite.env holds other services' tokens. Forge's trainer shares its container, and the other two need
    // nothing from it.
    const blocks = composeServices(code(read(join(repo, "compose.yaml"))));
    for (const name of ["argus-forge", "argus-survey", "argus-quarry", "argus-quarry-server"]) {
      expect(blocks[name], name).not.toMatch(/\/etc\/argus|8120/);
    }
    // Forge runs as uid 1000 since 0.5.0: it can't enter /root, and a volume on a directory the image lacks is root's.
    const train = composeServices(code(read(join(repo, "compose.train.yaml"))))["argus-forge"];
    expect(train).toContain("- forge-cache:/home/forge/.cache\n");
    expect(train).not.toContain("/root");
    // Docker's init would be PID 1, holding forge's token in an environment the trainer can read (argus-forge ADR-0012).
    for (const block of [blocks["argus-forge"], train]) expect(block).not.toMatch(/^\s*init:/m);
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
    expect(drift).toContain("OPSEC_NO_DENYLIST:");
    expect(drift).toMatch(/- id: pull[\s\S]*?continue-on-error: true/);
    expect(drift).toMatch(/- id: check\s*\n\s*if:[^\n]*steps\.pull\.outcome == 'success'/);
    expect(drift).toMatch(/- id: pr\s*\n\s*if:[^\n]*steps\.pull\.outcome == 'success'/);
    expect(drift).toMatch(/if:[^\n]*steps\.pull\.outcome == 'failure' \|\| steps\.check\.outcome == 'failure'/);
  });

  it.skipIf(!hasRepo)("wire-drift opens the blocked issue when the push or PR step fails too", () => {
    // Audit pack-argus-studio-9bab3c444d: a rejected push only turned the run red. Unlike pull and check, the pr step
    // fails the job, so the condition needs a status function or GitHub skips the step.
    const drift = code(read(join(repo, ".github/workflows/wire-drift.yml")));
    const report = drift.split("\n").find((line) => line.includes("steps.pull.outcome == 'failure'"));
    expect(report).toContain("steps.pr.outcome == 'failure'");
    expect(report).toMatch(/if: \$\{\{ !cancelled\(\) && /);
  });

  it.skipIf(!hasRepo)("wire-drift reads every page of the branch's commits before it overwrites the branch", () => {
    // Audit pack-argus-studio-95ebfdff99: one compare page holds at most 250 commits, so a person's commit after them
    // went uncounted and the force-push dropped it.
    const drift = code(read(join(repo, ".github/workflows/wire-drift.yml")));
    const compares = drift.split("\n").filter((line) => line.includes("/compare/dev...$remote"));
    expect(compares).toHaveLength(1);
    expect(compares[0]).toContain("gh api --paginate ");
    // --jq runs once per page: a count there would be one number per page.
    expect(compares[0]).not.toContain("length");
  });

  it.skipIf(!hasRepo)("wire-drift keeps the write token out of its checkouts and off its jobs", () => {
    // Audit pack-argus-studio-cde15507f3: the recordings job kept GITHUB_TOKEN in .git/config and set it job-wide.
    const drift = code(read(join(repo, ".github/workflows/wire-drift.yml")));
    const checkouts = drift.split(/- uses: actions\/checkout@/).slice(1);
    expect(checkouts).toHaveLength(2);
    for (const step of checkouts) expect(step.split(/\n {6}- /)[0]).toContain("persist-credentials: false");
    // A step's env sits at ten spaces; a job's or the workflow's would be shallower.
    const tokens = [...drift.matchAll(/^( *)GH_TOKEN:/gm)].map((m) => m[1].length);
    expect(tokens.length).toBeGreaterThan(0);
    expect(tokens.filter((indent) => indent !== 10)).toEqual([]);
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

  // Audit pack-argus-studio-e6fa28b692: `</b>` was read as a regex, which hid the code after it on that line.
  it("reads a JSX closing tag as a tag", () => {
    for (const line of [
      "<b>a</b>{offeredPolicies(p, c, devMode())}",
      "<>a</>{offeredPolicies(p, c, devMode())}",
      "<Ui.Tab>a</Ui.Tab >{offeredPolicies(p, c, devMode())}<br />",
    ]) {
      expect(enclosingCall(line, at(line)), line).toBe("offeredPolicies");
    }
    const stray = "offeredPolicies(p, <b>x</b>, nsfwBlur(<br />, devMode()))";
    expect(enclosingCall(stray, at(stray))).toBe("nsfwBlur");
    // A regex after a real less-than still hides its parenthesis.
    const compared = "offeredPolicies(p, a < /\\)/.exec(b), devMode())";
    expect(enclosingCall(compared, at(compared))).toBe("offeredPolicies");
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

  // Audit pack-argus-studio-d5f354c006: a bracket inside a literal must not shift the depth count.
  it("ignores brackets inside a string, template, comment or regex", () => {
    const hidden = 'offeredPolicies(p, nsfwBlur(")", devMode()))';
    expect(enclosingCall(hidden, at(hidden))).toBe("nsfwBlur");
    const paren = 'offeredPolicies("(", devMode())';
    expect(enclosingCall(paren, at(paren))).toBe("offeredPolicies");
    const tmpl = "offeredPolicies(p, nsfwBlur(`)`, devMode()))";
    expect(enclosingCall(tmpl, at(tmpl))).toBe("nsfwBlur");
    const commented = "offeredPolicies(p, nsfwBlur(/*)*/ devMode()))";
    expect(enclosingCall(commented, at(commented))).toBe("nsfwBlur");
    const re = "offeredPolicies(p, nsfwBlur(/)/, devMode()))";
    expect(enclosingCall(re, at(re))).toBe("nsfwBlur");
    // `return /re/` and `.../re/` are regexes. The space keeps the keyword off the slash, and a `)` inside one
    // must not make the nested call look like an argument of offeredPolicies.
    const returned = "offeredPolicies(p, nsfwBlur(() => {\n  return /)/;\n}, devMode()))";
    expect(enclosingCall(returned, at(returned))).toBe("nsfwBlur");
    const spread = "offeredPolicies(p, nsfwBlur(.../)/, devMode()))";
    expect(enclosingCall(spread, at(spread))).toBe("nsfwBlur");
    // A comment is not a token, so it must not hide the keyword or the spread from the slash.
    const block = "offeredPolicies(p, nsfwBlur(() => {\n  return /*)*/ /)/;\n}, devMode()))";
    expect(enclosingCall(block, at(block))).toBe("nsfwBlur");
    const lined = "offeredPolicies(p, nsfwBlur(() => {\n  return // )\n  /)/;\n}, devMode()))";
    expect(enclosingCall(lined, at(lined))).toBe("nsfwBlur");
    const spreadComment = "offeredPolicies(p, nsfwBlur(.../*)*/ /)/, devMode()))";
    expect(enclosingCall(spreadComment, at(spreadComment))).toBe("nsfwBlur");
    const kept = "offeredPolicies(rows.filter((v) => { return /^\\d+(\\d+)*/.test(v); }), devMode())";
    expect(enclosingCall(kept, at(kept))).toBe("offeredPolicies");
    // `obj.return / 2` and `a /*c*/ / 2` are division. `/a*/ / 2` divides a regex. `${/[)]/}` is a regex.
    const prop = "offeredPolicies(obj.return / 2, devMode())";
    expect(enclosingCall(prop, at(prop))).toBe("offeredPolicies");
    const commentedDiv = "offeredPolicies(a /*)*/ / 2, devMode())";
    expect(enclosingCall(commentedDiv, at(commentedDiv))).toBe("offeredPolicies");
    const divided = "offeredPolicies(p, nsfwBlur(() => { return /a*/ / 2; }, devMode()))";
    expect(enclosingCall(divided, at(divided))).toBe("nsfwBlur");
    const tmplRe = "offeredPolicies(p, nsfwBlur(`${/[)]/}`, devMode()))";
    expect(enclosingCall(tmplRe, at(tmplRe))).toBe("nsfwBlur");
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
