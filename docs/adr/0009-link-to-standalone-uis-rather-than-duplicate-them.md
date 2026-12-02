---
status: proposed
date: 2026-11-15
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [ui, navigation, suite]
---

# 0009. Link to each package's standalone UI rather than duplicate it

## Context and problem

Several suite packages ship their own demo UI: Lightbox, Cull and Safelight were already footer links (#154), Sightline
was linked rather than built as a Studio page because it serves a different audience (#156), and Mask got a footer link
with its compose profile (#183). argus-mint's UI, argus-assay, already had the drafts, catalogue, library and
new-draft pages that #157 planned to build again as `/mint` pages in Studio (#157, comment of 2026-11-15).

The nav also modelled one linear pipeline, 1 Gallery to 7 Darkroom, with a single "next stage" per page. Darkroom
branches instead: back to Forge, out to Mask and out to Mint (#236, "Problem").

## Decision drivers

- "The standalone UIs take priority (Lightbox, Cull, Safelight, Sightline, Mask, Assay)"; Studio templates from them
  where it needs to and avoids duplicating their pages (#236, "Direction").
- The nav should show which branches a stage leads to, not a single next stage (#236, "Direction").
- An external link should not appear for a UI that isn't deployed (#247, "What changes"; #237, "What").

## Considered options

For the nav (#236, "Options to decide between"):

1. **Keep the numbered core 1–7 and add per-page branch hand-offs** ("From here: Forge · Mask · Mint"), an external
   branch being a link to its standalone UI, shown when configured. Chosen (#247).
2. **Replace the numbered strip with groups** (Acquire & curate · Train & evaluate · Generate & use). Not chosen; no
   reason recorded.
3. **A small workflow map** on the home page or `/docs`, with a flat nav. Not chosen; no reason recorded.

For mint: build Studio's own `/mint` pages (#157) or link to argus-assay. Linking was chosen because assay already has
those pages and the standalone UIs take priority (#157, comment of 2026-11-15; #237, "Why a link").

## Decision

- Studio links to a package's standalone UI instead of building its own page for that work. Mint is a branch off
  Darkroom, not pipeline stage 8; `/mint` pages are parked, and if Studio ever needs mint views they are templated from
  argus-assay (#157, comment of 2026-11-15). The checkpoint-family grouping of #179 is parked with it and belongs in
  assay (smk762/argus-assay#5; #179, comment of 2026-11-15).
- Each link is runtime config (`ARGUS_LIGHTBOX_URL`, `ARGUS_CULL_URL`, `ARGUS_SAFELIGHT_URL`, `ARGUS_SIGHTLINE_URL`,
  `ARGUS_MASK_UI_URL`, `ARGUS_ASSAY_URL`, `ARGUS_PUPPET_UI_URL`, read in `lib/runtimeConfig.ts`). Unset or empty means
  no link (#154, #237, #289).
- `BRANCHES` in `lib/pipeline.ts` lists where a stage leads besides the next number. A `stage` branch is a Studio page
  and always shows; an `external` branch shows only when its URL is configured. `components/BranchHandoffs.tsx` renders
  them as a "From here:" row. The linear stages keep their `StageHandoff`s, which carry state a generic row would not
  (#247).
- argus-puppet is stage-less, a service other stages call, with no number in the nav. Studio renders what curator and
  proof return about pose, and links to puppet's demo UI from `/curate` and `/proof`; no Studio page duplicates
  puppet's views (#281, "Where puppet fits"; #289).

## Consequences

- Good: one copy of each package's pages, in the package that owns them (#157, comment of 2026-11-15).
- Good: the static demo sets no external URL, so it shows only stage branches (#247).
- Bad: a branch has to wait for its target UI. The `/darkroom` → Puppet pose-picker branch is held until puppet's demo
  UI can pick poses, so the link doesn't promise a missing page (#281, comment of 2026-12-02; smk762/argus-puppet#2).

## When to revisit

When Studio needs mint views of its own: then template them from argus-assay (#157, comment of 2026-11-15; #179,
comment of 2026-11-15).

## Sources

- smk762/argus-studio#157 and its comment of 2026-11-15 (link out, don't duplicate; mint parked).
- smk762/argus-studio#179, comment of 2026-11-15 (checkpoint grouping parked to smk762/argus-assay#5).
- smk762/argus-studio#236 (problem, direction, the three options) and PR #247 (option 1, `BRANCHES`, `branchesFrom`).
- PR smk762/argus-studio#237 (Assay link), #154 (Lightbox, Cull, Safelight footer links), #156 (Sightline), #183
  (Mask).
- smk762/argus-studio#281 and PR #289 (puppet stage-less, its branches and `ARGUS_PUPPET_UI_URL`).
- `frontend/src/lib/pipeline.ts`, `frontend/src/lib/runtimeConfig.ts`.
