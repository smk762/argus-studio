---
status: proposed
date: 2026-11-15
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [ci, testing, ui, static-demo]
---

# 0012. Property-test the static demo export with Bombadil, never a live backend

## Context and problem

`static-overflow` loads every exported route once and checks layout, console errors and CSP, but never clicks
anything, and vitest covers units. Neither explores sequences of interactions, "which is where Bombadil finds bugs"
(#240, "Goal"). Bombadil drives a real browser at random for a time budget and checks properties in every state it
reaches (#240).

Random clicks against a live Studio would press delete, purge and move (`CLAUDE.md` "CI / release").

## Decision drivers

- Repeatable runs that need no secrets or GPU services in CI: the static export has no backend behind it, while the
  live app needs its backends (#240, "Why the static export").
- Bombadil 0.7 marks `fuzz` and `shrink` experimental, so pin exact versions and measure noise before anything is
  required (#240, "Notes").
- Bombadil's resource metrics count uncollected garbage: `noResourceLeak` fired 11 times in a 4-minute run while a
  forced-GC Playwright measurement stayed flat (#242, spike comment of 2026-11-15).

## Considered options

For leak checking (#242, spike comment of 2026-11-15):

1. **Keep `noResourceLeak` in Bombadil** with `--instrument-javascript ""`, long windows and high thresholds.
2. **Treat `bombadil`-labelled issues as the signal** and confirm each with a forced-GC measurement.
3. **Split the job:** Bombadil checks behaviour, a deterministic forced-GC script checks leaks. Chosen, as "more
   reliable", with a result that can be trended (#242; PR #245).

For the action version, `bombadil-action@v2` (in #241's task) was replaced by `@v3`, because v2 runs Bombadil 0.6 and
the spec uses the 0.7 language (#241, spike comment; PR #243).

## Decision

- Bombadil runs only against `npm run build:static`'s export, served by `scripts/static-server.mjs` (#241, PR #243).
- PR job: `frontend/bombadil/spec.ts` (Bombadil's defaults plus Studio properties) for 3 minutes on every PR and push to
  `dev` (#241, PR #243), now through argus-ci's reusable `bombadil.yml@v1` (smk762/argus-ci#12, PR #271).
- Nightly: `bombadil-nightly.yml` runs the same spec for 45 minutes and opens one issue per violated property, and
  `scripts/check-leaks.mjs` reads node, listener, document and heap counts after a forced GC (#242, PR #245).
- The PR job started as `continue-on-error`, to be dropped after about two weeks without spurious failures (#241, "Done
  when"). PR #315 dropped it on 2026-12-02 (69 runs since 2026-11-19, no violations), and `bombadil` is a required check
  (#241, comment of 2026-12-02; PR #317).

## Consequences

- Good: it found a real bug that `static-overflow`'s single 390 px check couldn't: a 6 px sideways scroll at 604 px
  from the vendored dh-shared strip, fixed upstream (#241, comment of 2026-11-15).
- Good: other demo UIs adopt it with a short caller (smk762/argus-ci#12).
- Bad: it explores only what the static demo has; reaching a tab such as darkroom's History is rare in 3 minutes
  (PR #268).
- Bad: `noHorizontalScroll` needed a 1 s settle to ignore mid-reflow captures after a resize (#241, comment of
  2026-11-15).
- Gap: feeding nightly violations into the audit loop is still open (smk762/ai-code-auditor#50; #240).

## When to revisit

Not recorded. #242 says the leak thresholds are to be tuned after a few weeks of clean runs.

## Sources

- smk762/argus-studio#240 (epic: why Bombadil, why the static export, version notes).
- smk762/argus-studio#241, its spike comments of 2026-11-15 and closing comment of 2026-12-02; PR #243; PR #315.
- smk762/argus-studio#242 and its spike comment of 2026-11-15; PR #245.
- smk762/argus-ci#12, PR smk762/argus-studio#271 (reusable workflow).
- PR smk762/argus-studio#317 (required check in the rulesets).
- `CLAUDE.md` "Must never happen" (Bombadil row) and "CI / release".
