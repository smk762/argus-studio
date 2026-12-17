// The opsec gate for published docs (epic argus-studio#169, Approach 6): the
// one set of rules. src/lib/docsOpsec.ts re-exports it for the vitest gate over
// Studio's own /docs pages.
//
// It refuses, never redacts: a docs page that names a private or link-local
// address, a home-directory or server path, an email address, or a term on the
// private denylist fails, and the author swaps in a placeholder (`<GPU_HOST>`,
// `<LAN_HOST>`, `<AGENT_HOST>`) or a container path.
//
// Loopback (`localhost`, `127.0.0.1`) and documentation ranges are fine: they
// name nothing real. The denylist is never committed; CI passes it in through
// the `DOCS_OPSEC_DENYLIST` secret (comma or newline separated).

/** @typedef {"private-ip" | "link-local" | "home-path" | "server-path" | "email" | "denylist"} OpsecRule */
/** @typedef {{ rule: OpsecRule, match: string, line: number }} OpsecFinding */

const IPV4 = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;

/** @returns {OpsecRule | null} */
function ipv4Rule(a, b) {
  if (a === 10) return "private-ip";
  if (a === 172 && b >= 16 && b <= 31) return "private-ip";
  if (a === 192 && b === 168) return "private-ip";
  if (a === 100 && b >= 64 && b <= 127) return "private-ip"; // CGNAT / tailnets
  if (a === 169 && b === 254) return "link-local";
  return null;
}

// Not inside a longer path or word; a leading `/` only as `file:///`'s third.
const PATH_START = String.raw`(?<![A-Za-z0-9._~-])(?<!(?<!:\/)\/)`;
const NAME = "[A-Za-z0-9._-]+";
const NOT_AFTER_DRIVE = String.raw`(?<!(?<![A-Za-z0-9])[A-Za-z]:)`;

/** @type {{ rule: OpsecRule, re: RegExp }[]} */
const PATTERNS = [
  // IPv6 unique-local and link-local, written with at least one more group.
  { rule: "private-ip", re: /\bf[cd][0-9a-f]{2}:[0-9a-f:]*:[0-9a-f]+\b/gi },
  { rule: "link-local", re: /\bfe80:[0-9a-f:]*\b/gi },
  // A real user's home directory. `~/` alone stays allowed: it names no one.
  // A path starts after anything but a path character (`:`, `,`, `[`, `>` too:
  // PATH and volume specs, markup), or after `file://`; a `/home/…` inside a
  // longer path or URL (`/data/home/x`, `https://site/home/x`) is not one.
  // (`/Users/…` right after a lone drive letter is the Windows rule's.)
  { rule: "home-path", re: new RegExp(`${PATH_START}(\\/home\\/${NAME}|${NOT_AFTER_DRIVE}\\/Users\\/${NAME})`, "g") },
  // Windows, either case and either separator, escaped or not (`c:/users/x`, `C:\\Users\\x`).
  { rule: "home-path", re: new RegExp(`${PATH_START}([A-Za-z]:[\\\\/]+Users[\\\\/]+${NAME})`, "gi") },
  // Host mount points that only exist on one machine. Container paths
  // (`/data/…`, `/models`, `/app`) are the documented alternative.
  { rule: "server-path", re: new RegExp(`${PATH_START}(\\/(?:mnt|media|srv|volume\\d+)\\/${NAME})`, "g") },
  { rule: "email", re: /\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g },
];

// RFC 2606 / 6761 names: an address here reaches no one, so a docs example
// (`you@example.org` in a User-Agent) may use one.
const RESERVED_EMAIL_DOMAIN = /(?:^|\.)(?:example\.(?:com|net|org)|example|test|invalid|localhost)$/i;

/**
 * Parses the denylist secret: comma or newline separated, blanks dropped.
 * @param {string | undefined} raw
 * @returns {string[]}
 */
export function parseDenylist(raw) {
  return (raw ?? "")
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean);
}

/** The denylist from `DOCS_OPSEC_DENYLIST` (a CI secret, never committed). */
export function denylistFromEnv(env = process.env) {
  return parseDenylist(env.DOCS_OPSEC_DENYLIST);
}

/**
 * Every opsec problem in `text`, with its 1-based line. Empty means it may be
 * published. A denylist hit reports the entry's number, never the term.
 * @param {string} text
 * @param {string[]} [denylist]
 * @returns {OpsecFinding[]}
 */
export function opsecFindings(text, denylist = []) {
  /** @type {OpsecFinding[]} */
  const out = [];
  const lines = text.split("\n");
  const lowered = denylist.map((t) => t.toLowerCase());
  lines.forEach((lineText, i) => {
    const line = i + 1;
    for (const m of lineText.matchAll(IPV4)) {
      const octets = m.slice(1, 5).map(Number);
      if (octets.some((o) => o > 255)) continue;
      const rule = ipv4Rule(octets[0], octets[1]);
      if (rule) out.push({ rule, match: m[0], line });
    }
    for (const { rule, re } of PATTERNS) {
      for (const m of lineText.matchAll(re)) {
        if (rule === "email") {
          if (!RESERVED_EMAIL_DOMAIN.test(m[1])) out.push({ rule, match: m[0], line });
          continue;
        }
        out.push({ rule, match: (m[1] ?? m[0]).trim(), line });
      }
    }
    const low = lineText.toLowerCase();
    lowered.forEach((term, j) => {
      // Report the rule, never the term: the denylist is a secret.
      if (low.includes(term)) out.push({ rule: "denylist", match: `denylist entry #${j + 1}`, line });
    });
  });
  return out;
}
