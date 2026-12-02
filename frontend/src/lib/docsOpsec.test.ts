import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { denylistProblem, opsecFindings, parseDenylist } from "./docsOpsec";

describe("opsecFindings", () => {
  it("passes placeholders, loopback and container paths", () => {
    const ok = [
      "COMFYUI_URL=http://<GPU_HOST>:8188",
      "curl http://localhost:8101/health and http://127.0.0.1:11434",
      "mount the models at /data/models or ~/models",
      "the doc range 192.0.2.10 and version 10.4.1",
    ].join("\n");
    expect(opsecFindings(ok)).toEqual([]);
  });

  it("refuses private, CGNAT and link-local addresses", () => {
    const rules = opsecFindings("10.0.0.5 172.20.1.1 192.168.200.20 100.70.0.1 169.254.1.1 fe80::1 fd12:3456::1").map(
      (f) => f.rule,
    );
    expect(rules).toEqual(["private-ip", "private-ip", "private-ip", "private-ip", "link-local", "private-ip", "link-local"]);
  });

  it("refuses home and host-mount paths and emails, with the line", () => {
    const found = opsecFindings("ok\nsee /home/alice/models\n(/mnt/nas/photos)\nmail someone@realmail.net");
    expect(found.map((f) => [f.rule, f.line])).toEqual([
      ["home-path", 2],
      ["server-path", 3],
      ["email", 4],
    ]);
  });

  // Audit pack-argus-studio-f57e423ee8: a path after `:`, `/`, `,`, `[` or `>` is still a path.
  it("refuses a home or host path after any non-path character", () => {
    const lines = [
      "file:///home/alice/models",
      "PATH=$PATH:/home/alice/bin",
      "--mount=type=bind,src=/mnt/tank/data",
      "[/srv/argus]",
      "<code>/home/alice</code>",
      "-v /media/photos:/data/images",
    ];
    expect(opsecFindings(lines.join("\n")).map((f) => [f.rule, f.match, f.line])).toEqual([
      ["home-path", "/home/alice", 1],
      ["home-path", "/home/alice", 2],
      ["server-path", "/mnt/tank", 3],
      ["server-path", "/srv/argus", 4],
      ["home-path", "/home/alice", 5],
      ["server-path", "/media/photos", 6],
    ]);
  });

  it("passes /home inside a longer path or a URL", () => {
    expect(opsecFindings("/data/home/x and https://docs.example.org/home/page and ./srv/x and a.mnt/y")).toEqual([]);
  });

  // Audit pack-argus-studio-1dfc0e3066: Windows homes in either case and with either separator.
  it("refuses a Windows home in any case or separator", () => {
    const found = opsecFindings(String.raw`c:\Users\alice C:/Users/alice "C:\\Users\\alice" D:\users\bob`);
    expect(found.map((f) => [f.rule, f.match])).toEqual([
      ["home-path", String.raw`c:\Users\alice`],
      ["home-path", "C:/Users/alice"],
      ["home-path", String.raw`C:\\Users\\alice`],
      ["home-path", String.raw`D:\users\bob`],
    ]);
  });

  it("lets reserved example domains through (RFC 2606 / 6761)", () => {
    const text = "UA argus-quarry/0.1 (you@example.com), a@b.example.org, c@host.test, d@x.invalid, e@localhost.localhost";
    expect(opsecFindings(text)).toEqual([]);
    expect(opsecFindings("f@notexample.com").map((x) => x.rule)).toEqual(["email"]);
  });

  it("reports a denylist hit without echoing the term", () => {
    const found = opsecFindings("the Secret-Host box", parseDenylist(" secret-host ,\n\n"));
    expect(found).toEqual([{ rule: "denylist", match: "denylist entry #1", line: 1 }]);
  });
});

// The gate itself: every published docs source must pass. That is Studio's own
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

describe("denylistProblem", () => {
  it("fails closed on GitHub Actions when the secret is missing or blank", () => {
    expect(denylistProblem({ GITHUB_ACTIONS: "true" })).toMatch(/DOCS_OPSEC_DENYLIST/);
    expect(denylistProblem({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST: " ,\n" })).toMatch(/DOCS_OPSEC_DENYLIST/);
  });

  it("runs with a denylist, locally or on another runner without one, or where CI says it gets none", () => {
    expect(denylistProblem({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST: "secret-host" })).toBeNull();
    expect(denylistProblem({})).toBeNull();
    expect(denylistProblem({ CI: "true" })).toBeNull();
    expect(denylistProblem({ GITHUB_ACTIONS: "true", DOCS_OPSEC_DENYLIST_OPTIONAL: "1" })).toBeNull();
  });
});

describe("published docs opsec gate", () => {
  const denylist = parseDenylist(process.env.DOCS_OPSEC_DENYLIST);
  it("has its denylist (or an explicit opt-out)", () => {
    expect(denylistProblem(process.env)).toBeNull();
  });
  for (const file of PUBLISHED.flatMap(files)) {
    it(relative(ROOT, file), () => {
      expect(opsecFindings(readFileSync(file, "utf8"), denylist)).toEqual([]);
    });
  }
});
