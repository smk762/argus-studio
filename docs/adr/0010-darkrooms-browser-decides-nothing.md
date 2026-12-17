---
status: accepted
date: 2026-11-06
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [darkroom, safety, ui, testing]
---

# 0010. Darkroom's browser decides nothing: every verdict and image rule comes from the record

## Context and problem

argus-darkroom does guarded image generation and keeps a record of every attempt (#125). Its guards can delete, omit,
refuse or fail a generation, and a record's image can be removed later. If `/darkroom` worked out any of that itself,
a view could show an image the guards withheld, or name a rule that didn't fire.

The page was ported from argus-safelight's pure logic and components (PR #139). `hasImage()` was unit-tested, but
nothing checked that every view asked it before rendering an `<img>`, so "a new view could render one for a deleted,
omitted, refused or failed record" (#263).

## Decision drivers

- Rule names differ between policies: cortex 0.4.6 changed `adult-cinematic`'s letters, so B to G don't match the
  other adult policies, and darkroom asks UIs to read rule names from `/policies` rather than assume a letter (#125,
  comment of 2026-11-06).
- `POST /preflight` counts as a write, so `read_only` must disable it with generation (#125, comment of 2026-11-06).
- The image rule is "the most valuable invariant we could check", but no DOM attribute carried the outcome (#241,
  spike comment of 2026-11-15).

## Considered options

For enforcing the image rule, #263 listed a Bombadil property, a `data-outcome` attribute on the views, and optionally
a lint rule that `imageUrl(` appears only in files that call `hasImage(` (#263, "Task"). PR #268 did the first two,
added a render test, and checked the third as a test rather than lint. No alternative to the rule itself is recorded.

## Decision

- Outcome, cell states, blur and the fired rule all come from darkroom's record; the browser computes none of them
  (`CLAUDE.md` "Conventions & gotchas", added in PR #139). Rule names come from the data (#125, comment of
  2026-11-06).
- `hasImage()` (`lib/darkroom/outcome.ts`) is the gate: no image for a deleted, omitted, refused or failed record, or
  one whose image was removed. `ImageTile` calls it itself, so a caller that forgets cannot show a withheld image
  (#268).
- A view that shows one record spreads `recordMarks(record)` (`data-outcome`, `data-removed`) onto its element (#268).
- Checks: `components/darkroom/recordImages.test.ts` renders `ResultView`, `HistoryRow` and `ImageTile` for every
  fixture record and a removed copy of each served one, and decides "served" from the record, not through
  `hasImage()`; a test holds that an `<img>` in `components/darkroom/` sits only in a file that calls `hasImage()`;
  Bombadil's `darkroomWithholdsImages` fails any state where a view marked not served contains an `<img>` (#268).
  `lib/darkroom/outcome.test.ts` pins `hasImage()` itself (#255, #263).

## Consequences

- Good: a new view that forgets the gate fails a test on every PR. Planting an image for a deleted record made the
  render test fail three times (#268, "For the reviewer").
- Bad: the Bombadil property rarely runs. History is a tab, not a URL, so random clicks seldom reach it in the 3-minute
  PR run; the render test is the per-PR check (#268, "For the reviewer").
- Bad: a new view must join `recordImages.test.ts` by hand (`CLAUDE.md` "Conventions & gotchas").

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#125 and its comment of 2026-11-06 (darkroom's write flag, `/preflight` as a write, rule names
  from `/policies`).
- PR smk762/argus-studio#139 (the `/darkroom` stage and the "browser decides nothing" rule in `CLAUDE.md`).
- smk762/argus-studio#263 and PR #268 (`recordMarks`, `recordImages.test.ts`, `darkroomWithholdsImages`).
- smk762/argus-studio#241, spike comment of 2026-11-15; smk762/argus-studio#255 (must-never table).
- `CLAUDE.md` "Must never happen" (darkroom row) and "Conventions & gotchas" ("Darkroom's browser decides nothing").
