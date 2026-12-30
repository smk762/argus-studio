import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Every backend write is gated in its client (argus-studio#75). writeGates.test.ts
// proves the known writers refuse; this one finds the writers, so a new fetcher
// that sends anything but a GET fails here until it calls a guard before its
// fetch or is listed in UNGATED with the reason it needs none.

const LIB = join(process.cwd(), "src/lib");

/**
 * Non-GET fetchers that run no capability check, and why. Keep the reason
 * honest: "the server advertises nothing to check" is a gap upstream, not a
 * licence, and the entry goes when the server grows a flag.
 */
const UNGATED: Record<string, string> = {
  "forgeApi.ts inspectExport": "POST /inspect only reads an export; safe on a demo-safe host",
  "curatorApi.ts previewKeepSet": "POST /scan/{id}/select only computes a keep-set; nothing is written",
  "curatorApi.ts uploadImages": "curator /health advertises no upload flag; the server refuses without a source root",
  "lensApi.ts captionUrl": "captions one image and returns it; writes nothing",
  "lensApi.ts captionFilesStream": "captions uploaded files and returns them; writes nothing",
  "lensApi.ts captionManifestStream": "lens /health advertises no write flags (#105); sidecars are opt-in per request",
  "lensApi.ts immichCaptionStream": "lens /health advertises no write flags (#105); write-back is opt-in per request",
};

interface Fn {
  name: string;
  body: ts.Node;
  /** The declared type of each parameter, as written. */
  params: string[];
}

const paramTypes = (fn: ts.SignatureDeclaration) => fn.parameters.map((p) => p.type?.getText() ?? "");

function topLevelFunctions(source: ts.SourceFile): Fn[] {
  const fns: Fn[] = [];
  for (const stmt of source.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && stmt.body) {
      fns.push({ name: stmt.name.text, body: stmt.body, params: paramTypes(stmt) });
    } else if (ts.isVariableStatement(stmt)) {
      for (const d of stmt.declarationList.declarations) {
        const init = d.initializer;
        if (ts.isIdentifier(d.name) && init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          fns.push({ name: d.name.text, body: init.body, params: paramTypes(init) });
        }
      }
    }
  }
  return fns;
}

function calls(node: ts.Node): ts.CallExpression[] {
  const found: ts.CallExpression[] = [];
  const walk = (n: ts.Node) => {
    if (ts.isCallExpression(n)) found.push(n);
    ts.forEachChild(n, walk);
  };
  walk(node);
  return found;
}

const calleeName = (call: ts.CallExpression) => (ts.isIdentifier(call.expression) ? call.expression.text : null);

/** `fetch(…)`, or `window.fetch(…)`, `globalThis.fetch(…)` and the like: any call whose callee is named fetch. */
const isFetch = (call: ts.CallExpression) =>
  calleeName(call) === "fetch" || (ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "fetch");

/**
 * A property key's name: `method`, `"method"`, `` `method` `` and `["method"]` all read "method". A computed
 * key that is not a literal could be anything, so it is `undefined`, never a name that rules a write out.
 */
function keyName(name: ts.PropertyName | undefined): string | null | undefined {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isComputedPropertyName(name)) {
    const e = name.expression;
    return ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e) ? e.text : undefined;
  }
  return null;
}

/**
 * The method an object-literal init sends, read the way JavaScript does: the last
 * property that can set `method` wins. A spread, a computed key that is not a
 * literal, a shorthand `method` or a non-literal value could each set any method,
 * so the method is `null` (unknown) when one of them has the last word. No such
 * property at all is `undefined`: the init does not set a method. fetch then
 * keeps the Request's own method, and only a bare URL defaults to GET
 * (audit pack-argus-studio-d908ad537f).
 */
function initMethod(init: ts.ObjectLiteralExpression): string | null | undefined {
  let method: string | null | undefined = undefined;
  for (const prop of init.properties) {
    if (ts.isSpreadAssignment(prop)) {
      method = null;
      continue;
    }
    const name = keyName(prop.name);
    if (name === undefined) method = null;
    else if (name === "method") {
      method =
        ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.initializer) ? prop.initializer.text.toUpperCase() : null;
    }
  }
  return method;
}

function unwrap(expr: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(expr)) expr = expr.expression;
  return expr;
}

/** `Request` or `window.Request` / `globalThis.Request`: the constructor, not some other `Request`. */
function isRequestConstructor(expr: ts.Expression): boolean {
  if (ts.isIdentifier(expr)) return expr.text === "Request";
  return ts.isPropertyAccessExpression(expr) && expr.name.text === "Request";
}

function isRequest(expr: ts.Expression): expr is ts.NewExpression {
  return ts.isNewExpression(expr) && !!expr.expression && isRequestConstructor(expr.expression);
}

/**
 * The method a `new Request(input, init)` sends. A spread or a named init could be anything, and an init that
 * sets no method leaves the input's own: GET for a URL, whatever it carries for a Request
 * (audit pack-argus-studio-b4444197a3).
 */
function requestMethod(expr: ts.NewExpression): string | null {
  const args = expr.arguments;
  if (!args || args.some((arg) => ts.isSpreadElement(arg))) return null;
  const init = args[1];
  if (init && !ts.isObjectLiteralExpression(init)) return null;
  const method = init && initMethod(init);
  return method === undefined ? inputMethod(args[0]) : method;
}

/** The method fetch or `new Request` takes from its first argument when no init sets one; null when it can't be read. */
function inputMethod(input: ts.Expression | undefined): string | null {
  if (!input || ts.isSpreadElement(input)) return null;
  if (provablyGet(input)) return "GET";
  const expr = unwrap(input);
  return isRequest(expr) ? requestMethod(expr) : null;
}

/** Helpers the clients pass to fetch that return a URL string. Any other call could return a Request. */
const URL_BUILDERS = new Set(["demoAsset", "String"]);

/** A call that returns a string: a known URL builder, or `x.toString()`. */
function returnsUrl(call: ts.CallExpression): boolean {
  if (URL_BUILDERS.has(calleeName(call) ?? "")) return true;
  return ts.isPropertyAccessExpression(call.expression) && call.expression.name.text === "toString";
}

/**
 * A first argument fetch will treat as a GET URL: a string or template, or a `new Request` whose method
 * is the literal GET (audit pack-argus-studio-3aeca43c29). An identifier could be a Request of any method.
 */
function provablyGet(arg: ts.Expression | undefined): boolean {
  if (!arg || ts.isSpreadElement(arg)) return false;
  const expr = unwrap(arg);
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr) || ts.isTemplateExpression(expr)) return true;
  if (isRequest(expr)) return requestMethod(expr) === "GET";
  // A URL chosen by a conditional, or built by a known helper, is still a URL. An identifier could be a Request,
  // and so could what any other call returns: `fetch(req.clone())` (audit pack-argus-studio-24c5a9fbbb).
  if (ts.isConditionalExpression(expr)) return provablyGet(expr.whenTrue) && provablyGet(expr.whenFalse);
  return ts.isCallExpression(expr) && returnsUrl(expr);
}

/**
 * A `fetch` that is not provably a GET. A spread argument (`fetch(...args)`) could carry any method, and
 * so could a first argument that is not a URL (`fetch(new Request(u, { method: "DELETE" }))`, `fetch(req)`)
 * when no init overrides it (audit pack-argus-studio-3aeca43c29). An init passed by name could too.
 */
function isWrite(call: ts.CallExpression): boolean {
  if (!isFetch(call)) return false;
  if (call.arguments.some((arg) => ts.isSpreadElement(arg))) return true;
  const init = call.arguments[1];
  if (!init) return !provablyGet(call.arguments[0]);
  if (!ts.isObjectLiteralExpression(init)) return true;
  const method = initMethod(init);
  // An init that does not set `method` leaves the first argument's method in place.
  if (method === undefined) return !provablyGet(call.arguments[0]);
  return method !== "GET";
}

/** The method of a write, or null when it is not known to be a literal (an init by name, a spread, a Request of unknown method, …). */
function methodOf(call: ts.CallExpression): string | null {
  if (call.arguments.some((arg) => ts.isSpreadElement(arg))) return null;
  const init = call.arguments[1];
  if (init && !ts.isObjectLiteralExpression(init)) return null;
  if (init && ts.isObjectLiteralExpression(init)) {
    const method = initMethod(init);
    if (method !== undefined) return method;
  }
  return inputMethod(call.arguments[0]);
}

/**
 * A write that removes something: a DELETE, or a method that cannot be read and
 * so could be one, a URL with a `/purge` or `/delete` segment, or a function
 * named for it (the purge helpers take their path as an argument, so only the
 * name says what they do).
 */
function isDestructive(fn: Fn, writes: ts.CallExpression[]): boolean {
  if (/purge|delete|remove/i.test(fn.name)) return true;
  return writes.some((w) => {
    const method = methodOf(w);
    return method === null || method === "DELETE" || /\/(purge|delete)\b/.test(w.arguments[0]?.getText() ?? "");
  });
}

interface Writer {
  key: string;
  gated: boolean;
  /** Null for a write that removes nothing; otherwise whether it spends a confirmation first. */
  confirmed: boolean | null;
}

/** The name a function goes by: its own, or that of the declaration, property or method that holds it. */
function nameOf(fn: ts.Node): string {
  const line = fn.getSourceFile().getLineAndCharacterOfPosition(fn.getStart()).line + 1;
  for (let n: ts.Node = fn; !ts.isSourceFile(n); n = n.parent) {
    const named = n as ts.Node & { name?: ts.PropertyName | ts.BindingName };
    if (named.name && (ts.isIdentifier(named.name) || ts.isStringLiteral(named.name))) return named.name.text;
    if (ts.isExportAssignment(n) || (ts.isFunctionDeclaration(n) && !n.name)) return "default";
    // Climb through a call that wraps the function (`withRetry(async () => …)`) to whatever holds it.
    if (n !== fn && (ts.isFunctionLike(n) || ts.isBlock(n))) break;
  }
  return `<anonymous:${line}>`;
}

/**
 * Writes outside every function {@link topLevelFunctions} knows (an object-literal
 * or class method, an arrow wrapped in a call, an unnamed default export, or a
 * statement at module scope), each grouped under its nearest enclosing function,
 * or the module itself, so they are checked like any other writer.
 */
function strayWriters(source: ts.SourceFile, fns: Fn[]): Fn[] {
  const known = fns.map((fn) => fn.body);
  const strays = new Map<ts.Node, Fn>();
  for (const call of calls(source).filter(isWrite)) {
    if (known.some((body) => call.getStart() >= body.getStart() && call.getEnd() <= body.getEnd())) continue;
    const isFn = (n: ts.Node): n is ts.FunctionLikeDeclaration => ts.isFunctionLike(n) && "body" in n && !!n.body;
    let owner: ts.Node = call.parent;
    while (!isFn(owner) && !ts.isSourceFile(owner.parent)) owner = owner.parent;
    if (strays.has(owner)) continue;
    if (!isFn(owner)) {
      // At module scope: the statement itself is the unit, named for what it declares.
      const decl = ts.isVariableStatement(owner) ? owner.declarationList.declarations[0] : undefined;
      const name = decl && ts.isIdentifier(decl.name) ? decl.name.text : `<module:${source.getLineAndCharacterOfPosition(owner.getStart()).line + 1}>`;
      strays.set(owner, { name, body: owner, params: [] });
    } else {
      strays.set(owner, { name: nameOf(owner), body: owner.body!, params: paramTypes(owner) });
    }
  }
  return [...strays.values()];
}

function writersIn(file: string, text: string): Writer[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const top = topLevelFunctions(source);
  const fns = [...top, ...strayWriters(source, top)];

  // A guard is requireCapability, or a function of this file that calls one.
  const guards = new Set(["requireCapability"]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const fn of fns) {
      if (guards.has(fn.name)) continue;
      const guardsItself = calls(fn.body).some((c) => guards.has(calleeName(c) ?? ""));
      const sends = calls(fn.body).some(isWrite);
      // A writer that guards itself is a gated writer, not a guard for others.
      if (guardsItself && !sends) {
        guards.add(fn.name);
        grew = true;
      }
    }
  }

  const writers: Writer[] = [];
  for (const fn of fns) {
    const all = calls(fn.body);
    const writes = all.filter(isWrite);
    if (!writes.length) continue;
    const firstWrite = Math.min(...writes.map((w) => w.getStart()));
    const gated = all.some((c) => guards.has(calleeName(c) ?? "") && c.getStart() < firstWrite);
    const spends = all.some((c) => calleeName(c) === "spendConfirmation" && c.getStart() < firstWrite);
    const confirmed = isDestructive(fn, writes) ? spends && fn.params.includes("Confirmed") : null;
    writers.push({ key: `${file} ${fn.name}`, gated, confirmed });
  }
  return writers;
}

const clients = readdirSync(LIB)
  .filter((f) => /Api\.ts$/.test(f))
  .sort();
const writers = clients.flatMap((f) => writersIn(f, readFileSync(join(LIB, f), "utf8")));

describe("write gate coverage", () => {
  it("finds the clients and their writers", () => {
    expect(clients).toEqual(
      expect.arrayContaining(["atlasApi.ts", "curatorApi.ts", "darkroomApi.ts", "forgeApi.ts", "galleryApi.ts", "lensApi.ts", "proofApi.ts"]),
    );
    // If the scan stops seeing fetches, every check below passes on nothing.
    expect(writers.length).toBeGreaterThanOrEqual(25);
    for (const f of clients) expect(writers.some((w) => w.key.startsWith(`${f} `)), f).toBe(true);
  });

  it("every write fetcher runs a capability guard before its fetch, or says why not", () => {
    const ungated = writers.filter((w) => !w.gated && !(w.key in UNGATED)).map((w) => w.key);
    expect(ungated).toEqual([]);
  });

  it("every fetcher that deletes takes the user's confirmation and spends it before its fetch (#262)", () => {
    const destructive = writers.filter((w) => w.confirmed !== null);
    // curator: a cached scan, scan images, every scan. darkroom: an image, the purges. proof: the purges.
    expect(destructive.map((w) => w.key)).toEqual(
      expect.arrayContaining([
        "curatorApi.ts deleteCachedScan",
        "curatorApi.ts deleteScanImages",
        "curatorApi.ts purgeScans",
        "darkroomApi.ts removeImage",
        "darkroomApi.ts postPurge",
        "proofApi.ts postPurge",
      ]),
    );
    expect(destructive.filter((w) => !w.confirmed).map((w) => w.key)).toEqual([]);
  });

  // ADR 0016: these services take a service token on every write, which only the
  // studio's server holds, so each write goes through its proxy, never straight
  // to the service. A read may still go direct.
  it.each([
    ["lensApi.ts", "lensWriteUrl"],
    ["curatorApi.ts", "curatorWriteUrl"],
    ["forgeApi.ts", "forgeWriteUrl"],
    ["proofApi.ts", "proofWriteUrl"],
  ])("%s sends every write through the studio's proxy (%s)", (file, base) => {
    const source = ts.createSourceFile(file, readFileSync(join(LIB, file), "utf8"), ts.ScriptTarget.Latest, true);
    const writes = calls(source).filter(isWrite);
    expect(writes.length).toBeGreaterThan(0);
    const direct = writes.map((w) => w.arguments[0]?.getText() ?? "").filter((url) => !url.startsWith(`\`\${${base}()}/`));
    expect(direct).toEqual([]);
  });

  it("lists no exemption for a fetcher that is gated or gone", () => {
    const live = new Set(writers.filter((w) => !w.gated).map((w) => w.key));
    expect(Object.keys(UNGATED).filter((k) => !live.has(k))).toEqual([]);
  });

  it("sees through the shapes a write can take", () => {
    const sample = `
      const requireWrite = (s) => requireCapability(memo, allows, "no", s);
      export async function gated() { await requireWrite(); return fetch(u, { method: "DELETE" }); }
      export async function late() { const r = await fetch(u, { method: "POST" }); await requireWrite(); return r; }
      export async function bare() { return fetch(u, { method: "POST" }); }
      export async function byName(init) { return fetch(u, init); }
      export async function spread(o) { return fetch(u, { ...o }); }
      export const arrow = async () => fetch(u, { method: verb });
      export async function read() { return fetch("/u", { signal }); }
      export async function plainGet() { return fetch(u, { method: "GET" }); }
      export async function viaWindow() { return window.fetch(u, { method: "POST" }); }
      export async function viaGlobal() { return globalThis.fetch(u, { method: "DELETE" }); }
      export async function quoted() { return fetch(u, { "method": "POST" }); }
      export async function computed() { return fetch(u, { ["method"]: "DELETE" }); }
      export async function anyKey(k) { return fetch(u, { [k]: "POST" }); }
      export async function quotedGet() { return fetch(u, { "method": "GET" }); }
      export async function viaRequest() { return fetch(new Request(u, { method: "DELETE" })); }
      export async function viaSpread(args) { return fetch(...args); }
      export async function requestGet() { return fetch(new Request("/u")); }
      export async function requestGetMethod() { return fetch(new Request(u, { method: "GET" })); }
      export async function requestPost() { return fetch(new Request(u, { method: "POST" })); }
      export async function byRequest(req) { return fetch(req); }
      export async function requestDeleteSignal() { return fetch(new Request(u, { method: "DELETE" }), { signal }); }
      export async function requestSignal(req) { return fetch(req, { signal }); }
      export async function requestGetSignal() { return fetch(new Request("/u"), { signal }); }
      export async function requestDeleteThenGet() { return fetch(new Request(u, { method: "DELETE" }), { method: "GET" }); }
    `;
    expect(writersIn("x.ts", sample)).toEqual([
      { key: "x.ts gated", gated: true, confirmed: false },
      { key: "x.ts late", gated: false, confirmed: null },
      { key: "x.ts bare", gated: false, confirmed: null },
      // A method that cannot be read could be a DELETE, so it needs the user's confirm.
      { key: "x.ts byName", gated: false, confirmed: false },
      { key: "x.ts spread", gated: false, confirmed: false },
      { key: "x.ts arrow", gated: false, confirmed: false },
      // Audit pack-argus-studio-6b90a662eb: a member-expression fetch is a fetch.
      { key: "x.ts viaWindow", gated: false, confirmed: null },
      { key: "x.ts viaGlobal", gated: false, confirmed: false },
      // Audit pack-argus-studio-e2949a586f: a quoted or computed key can name the method too.
      { key: "x.ts quoted", gated: false, confirmed: null },
      { key: "x.ts computed", gated: false, confirmed: false },
      { key: "x.ts anyKey", gated: false, confirmed: false },
      // Audit pack-argus-studio-3aeca43c29: a Request or a spread argument can carry any method.
      // `new Request("/u")` and `new Request(u, { method: "GET" })` are GETs, so they are not writers.
      { key: "x.ts viaRequest", gated: false, confirmed: false },
      { key: "x.ts viaSpread", gated: false, confirmed: false },
      { key: "x.ts requestPost", gated: false, confirmed: null },
      { key: "x.ts byRequest", gated: false, confirmed: false },
      // Audit pack-argus-studio-d908ad537f: an init that does not set method keeps the Request's method.
      { key: "x.ts requestDeleteSignal", gated: false, confirmed: false },
      { key: "x.ts requestSignal", gated: false, confirmed: false },
    ]);
  });

  // Audit pack-argus-studio-b4444197a3: `new Request(input)` copies an input Request's method.
  it("follows a Request built from another Request to the method it inherits", () => {
    const sample = `
      export async function copied(req) { return fetch(new Request(req)); }
      export async function copiedSignal(req) { return fetch(new Request(req, { signal })); }
      export async function nestedDelete() { return fetch(new Request(new Request("/u", { method: "DELETE" }), { signal })); }
      export async function nestedPost() { return fetch(new Request(new Request("/u", { method: "POST" }))); }
      export async function nestedGet() { return fetch(new Request(new Request("/u"), { signal })); }
      export async function copiedAsGet(req) { return fetch(new Request(req, { method: "GET" })); }
    `;
    expect(writersIn("x.ts", sample)).toEqual([
      { key: "x.ts copied", gated: false, confirmed: false },
      { key: "x.ts copiedSignal", gated: false, confirmed: false },
      { key: "x.ts nestedDelete", gated: false, confirmed: false },
      { key: "x.ts nestedPost", gated: false, confirmed: null },
    ]);
  });

  // Audit pack-argus-studio-24c5a9fbbb: a call can return a Request as well as a URL.
  it("takes a call's result for a URL only when the helper is known to return one", () => {
    const sample = `
      export async function built(id) { return fetch(makeReq(id)); }
      export async function cloned(req) { return fetch(req.clone(), { signal }); }
      export async function eitherWay() { return fetch(DEMO ? demoAsset("a.json") : makeReq()); }
      export async function wrapped() { return fetch(new Request(makeReq())); }
      export async function asset() { return fetch(DEMO ? demoAsset("a.json") : "/a", { signal }); }
      export async function stringified(url) { return fetch(String(url)); }
      export async function urlToString(url) { return fetch(url.toString(), { signal }); }
    `;
    expect(writersIn("x.ts", sample)).toEqual([
      { key: "x.ts built", gated: false, confirmed: false },
      { key: "x.ts cloned", gated: false, confirmed: false },
      { key: "x.ts eitherWay", gated: false, confirmed: false },
      { key: "x.ts wrapped", gated: false, confirmed: false },
    ]);
  });

  // Audit pack-argus-studio-d9eb9a24eb: the last property to set the method wins.
  it("reads the method the way fetch does: the last word wins", () => {
    const sample = `
      export async function getThenSpread(o) { return fetch(u, { method: "GET", ...o }); }
      export async function getThenKey(k) { return fetch(u, { method: "GET", [k]: "POST" }); }
      export async function postThenSpread(o) { return fetch(u, { method: "POST", ...o }); }
      export async function spreadThenGet(o) { return fetch(u, { ...o, method: "GET" }); }
      export async function spreadThenPost(o) { return fetch(u, { ...o, method: "POST" }); }
      export async function getThenPost() { return fetch(u, { method: "GET", method: "POST" }); }
    `;
    expect(writersIn("x.ts", sample)).toEqual([
      { key: "x.ts getThenSpread", gated: false, confirmed: false },
      { key: "x.ts getThenKey", gated: false, confirmed: false },
      { key: "x.ts postThenSpread", gated: false, confirmed: false },
      { key: "x.ts spreadThenPost", gated: false, confirmed: null },
      { key: "x.ts getThenPost", gated: false, confirmed: null },
    ]);
  });

  // Audit pack-argus-studio-fe7ef6d550: a writer need not be a top-level function or const.
  it("finds writers in methods, wrapped arrows, default exports and module scope", () => {
    const sample = `
      export const api = { async del() { return fetch(u, { method: "DELETE" }); }, "save": async () => fetch(u, { method: "POST" }) };
      export class Client { async post() { await requireCapability(m, a, "no"); return fetch(u, { method: "POST" }); } }
      export const wrapped = withRetry(async () => fetch(u, { method: "POST" }));
      export default async function (confirmed: Confirmed) { spendConfirmation(confirmed); return fetch(u, { method: "DELETE" }); }
      export const pending = fetch(u, { method: "POST" });
      export async function outer() { await requireCapability(m, a, "no"); return retry(() => fetch(u, { method: "POST" })); }
      void fetch(u, { method: "DELETE" });
    `;
    expect(writersIn("x.ts", sample)).toEqual([
      { key: "x.ts outer", gated: true, confirmed: null },
      { key: "x.ts del", gated: false, confirmed: false },
      { key: "x.ts save", gated: false, confirmed: null },
      { key: "x.ts post", gated: true, confirmed: null },
      { key: "x.ts wrapped", gated: false, confirmed: null },
      { key: "x.ts default", gated: false, confirmed: true },
      { key: "x.ts pending", gated: false, confirmed: null },
      { key: "x.ts <module:8>", gated: false, confirmed: false },
    ]);
  });

  it("tells a confirmed delete from one that only looks it", () => {
    const sample = `
      export async function dropIt(id: string, confirmed: Confirmed) { spendConfirmation(confirmed); await requireCapability(m, a, "no"); return fetch(u, { method: "DELETE" }); }
      export async function unasked(id: string) { await requireCapability(m, a, "no"); return fetch(u, { method: "DELETE" }); }
      export async function unspent(id: string, confirmed: Confirmed) { await requireCapability(m, a, "no"); return fetch(u, { method: "DELETE" }); }
      export async function tooLate(id: string, confirmed: Confirmed) { const r = await fetch(\`\${base()}/purge/\${id}\`, { method: "POST" }); spendConfirmation(confirmed); return r; }
      export async function purgeThings(path: string) { return fetch(base() + path, { method: "POST" }); }
      export async function save(body: string) { return fetch(u, { method: "POST", body }); }
    `;
    expect(writersIn("x.ts", sample).map((w) => [w.key, w.confirmed])).toEqual([
      ["x.ts dropIt", true],
      ["x.ts unasked", false],
      ["x.ts unspent", false],
      ["x.ts tooLate", false],
      ["x.ts purgeThings", false],
      ["x.ts save", null],
    ]);
  });
});
