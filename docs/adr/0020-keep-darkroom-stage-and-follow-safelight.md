---
status: proposed
date: 2026-12-28
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [darkroom, ui, navigation, suite]
---

# 0020. Keep `/darkroom` in Studio as stage 7 and follow Safelight deliberately

## Context and problem

ADR 0009 (accepted 2026-11-15) establishes that Studio links to each package's standalone UI rather than duplicating
its pages. Studio's `/darkroom` page (`frontend/src/components/darkroom/` and `frontend/src/lib/darkroom/`, ported
from `argus-safelight` in PR #139 before ADR 0009) is an exception: it is a second copy of Safelight's UI, and over
time both its bundled fixture records and its components (`live.ts`, `shields.ts`, `compose.ts`, and input-image form
controls) drifted from `argus-safelight` (#397).

## Decision drivers

- `/darkroom` is stage 7 of Studio's core 1–7 pipeline and receives the direct handoff from `/proof` (carrying the
  evaluated LoRA / checkpoint context into generation), which a standalone footer link does not provide.
- The static demo (`studio.dragonhound.dev`) sets no external standalone UI URLs (ADR 0009), so keeping `/darkroom`
  with its read-only canned fixture lets visitors inspect guarded generation outcomes end-to-end inside the demo.
- Unchecked copies drift silently: the fixture records fell behind Safelight (`0.1.4.dev82` vs `dev179`) and
  Safelight's `VERDICT` ESLint rules were missing here (#397).

## Considered options

1. **Keep `/darkroom` in Studio and pin how it follows Safelight.** Chosen (#397).
2. **Replace `/darkroom` with the Safelight footer link**, keeping only the Proof handoff. Not chosen: removes stage 7
   from the core pipeline and from the static demo.

## Decision

- Studio keeps `/darkroom` as stage 7 of the core pipeline, as a documented exception to ADR 0009's general rule
  against duplicating standalone UIs. Safelight remains the upstream reference for darkroom UI behaviour and fixtures.
- **Wire contract and fixtures stay pinned in `frontend/schema/pins.json`**:
  - `darkroom` pins `argus-darkroom`'s wire schema (`schema/darkroom-wire.schema.json`), generating
    `src/lib/generated/darkroom.ts`.
  - `darkroom-fixture` pins `argus-safelight`'s `fixture/` JSON files (`darkroom.json`, `models.json`, `policies.json`,
    and `records/fx-*.json`) with per-file sha256s in `schema/pins.json`. `npm run wire:check` fails on drift, and
    `npm run wire:pull -- darkroom-fixture` (plus `wire-drift.yml`) re-syncs them.
- **Safety invariants stay in step**: Safelight's `VERDICT` ESLint rules (no client-side score/threshold comparisons
  and no policy-mode inference from policy names) are enforced in `frontend/eslint.config.mjs` for darkroom paths,
  alongside `recordImages.test.ts` (ADR 0010).
- **UI features follow Safelight intentionally, not by ad-hoc edits**: `/darkroom` does not need to mirror every
  Safelight-only workflow immediately, but shared pure helpers and new darkroom capabilities (such as input-image
  modes) should be ported from `argus-safelight` rather than invented independently.

## Consequences

- Good: Stage 7, the `/proof` → `/darkroom` handoff, and the static demo's darkroom walkthrough remain intact.
- Good: Fixture drift and missing verdict lints are now caught automatically in CI.
- Bad: Studio still carries ~3,000 lines of darkroom UI that must be updated when `argus-darkroom` or
  `argus-safelight` adds features Studio wants to expose.

## When to revisit

If `argus-safelight` gains deep-link support for the `/proof` handoff and the static demo no longer needs an embedded
`/darkroom` stage, `/darkroom` can be retired in favour of linking to Safelight under ADR 0009.

## Sources

- smk762/argus-studio#397 (audit of `/darkroom` duplication, fixture drift, and verdict lint).
- ADR 0009 (`0009-link-to-standalone-uis-rather-than-duplicate-them.md`).
- ADR 0010 (`0010-darkrooms-browser-decides-nothing.md`).
- `frontend/schema/pins.json`, `frontend/scripts/wire-types.mjs`, `frontend/eslint.config.mjs`.
