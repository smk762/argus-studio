---
status: superseded
date: 2026-11-13
deciders: [smk762]
supersedes: []
superseded-by: [18]
tags: [demo, static-export, recordings, deploy]
---

# 0006. Publish the public demo as a static export that replays recordings

## Context and problem

The public demo had to be hostable on Cloudflare Pages "with no backends" (#167). The normal build renders every page
per request and its pages call live services, so a page with no backend would show a spinner or "server not running"
(c57c0d1: `/gallery` "explains what it needs instead of 'server not running'").

What the demo shows must also match the packages it claims to show. The suite's sync rule puts docs, demo data and
package versions "in sync at the tip of `dev`" (#170, "Sync rule").

## Decision drivers

- A public demo with no backend, on a static host (#167).
- The normal build stays unchanged and per-request (#167; b035c48).
- Recorded samples follow each package's `dev` HEAD (#170, #207).

## Considered options

Not recorded.

## Decision

- `npm run build:static` sets `NEXT_PUBLIC_DEMO_STATIC=1` and builds a Next `output: "export"` to `frontend/out/`; the
  normal build is unchanged (#167; b035c48). It is a separate build, not a runtime mode.
- `lib/staticDemo.ts` exports the inlined `STATIC_DEMO` constant. It is the one sanctioned literal
  `process.env.NEXT_PUBLIC_*` read, which ESLint enforces (ca6149f, #255; `CLAUDE.md` "Must never happen").
  `runtimeConfig()` returns a fixed demo config, and the layout uses `await connection()` unless `STATIC_DEMO`,
  because segment config must be a literal (b035c48).
- Every page renders backend-free: it swaps its API calls for bundled recordings under `public/demo/` (plus
  `lib/lensSample.ts` and `public/curator-sample/`) (#167; c57c0d1; `frontend/schema/demo.json`). A new page must do
  the same, with `<RecordedDemoNote>`, never a spinner or "unreachable" (`CLAUDE.md` "Static demo build").
- Recordings follow `dev` HEAD. `frontend/schema/demo.json` records each recording's commit and version, and
  `demoRecordings.test.ts` fails if a recording, that record or curator's wire pin disagree (#207). The `wire-drift`
  workflow keeps one "Demo recordings behind dev" issue, since re-recording needs a GPU (#207; #250, #285 are such
  issues). A failing sync names the re-record recipe (#259).
- Recorded output is re-recorded with the scripts, never hand-edited (`scripts/make_curator_sample.py`,
  `scripts/record_curator_demo.py`; #207; `CLAUDE.md` "Must never happen").
- The export gets its own build-time CSP and `_headers` ([ADR-0007](0007-a-per-request-nonce-csp-and-trusted-types-report-only-first.md); #167).
- `deploy-demo.yml` deploys it to Cloudflare Pages: first every green `dev` commit to production (#200), then through
  argus-ci's `pages-deploy` action (#312), and now `dev` to staging and a `v*` tag to production (#316).
- CI's `static-overflow` and Bombadil jobs run against this export, never a live backend (#243; `CLAUDE.md` "CI /
  release").

## Consequences

- Good: the demo needs no backend, GPU or runtime config, and the export gives CI a safe target for random
  interaction (#167, #243).
- Good: a recording that falls behind its package is reported as an issue rather than drifting silently (#207).
- Bad: re-recording needs a GPU, so a recording can sit behind `dev` until one is free; #285 is open (#207, #285).
- Bad: not every page is a recording of its package at `dev`: `/proof` is a hand-shaped sample labelled as such, and
  `/atlas` stayed on an older recording (#207, "Not re-recorded").

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#167 (static build mode, recordings, build-time CSP); commits b035c48 and c57c0d1.
- smk762/argus-studio#170, "Sync rule" (sync at the tip of `dev`).
- smk762/argus-studio#207 (`demo.json`, `demoRecordings.test.ts`, the recordings job, the re-record scripts).
- smk762/argus-studio#250, #285 ("Demo recordings behind dev"), #259 ("Wire schema sync blocked").
- smk762/argus-studio#255 and commit ca6149f (the ESLint rule on literal env reads).
- smk762/argus-studio#200, #312, #316 (deploys).
- smk762/argus-studio#243 (Bombadil on the static export).
- `CLAUDE.md` "Must never happen", "Conventions & gotchas" ("Static demo build") and "CI / release".
