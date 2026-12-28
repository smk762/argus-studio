---
status: superseded
date: 2026-11-07
deciders: [smk762]
supersedes: []
superseded-by: [17]
tags: [safety, curator, darkroom, config]
---

# 0011. Dev mode reaches only the policy list, and never skips a delete's confirm

## Context and problem

Curator's `adult-*` SingGuard policies are under evaluation: curator's `guard.py` asks UIs to keep them out until its
evaluation picks one, but `/detectors` lists them, so `/curate`'s scan form was offering them (#150). Developers still
need to run them, and to clear QA leftovers that normal mode can't delete (#153).

A single `DEVMODE` flag that loosened more than it named could reach viewing, moving, bakes, fetches or NSFW handling on
a deployed Studio.

## Decision drivers

- Curator's own request to keep the policies out of normal UI (#150).
- Keep a policy the form already holds visible, so "Again" cannot refill a scan with a policy nobody can see (#150).
- QA needs to delete rejected frames and darkroom records, and each delete must still take a click and a confirm
  (#153).

## Considered options

1. **`DEVMODE` offers the hidden policies and loosens deleting only.** Chosen (#150, #151, #153).
2. **`DEVMODE` changes the UI's policy list only, and does not set curator's `CURATOR_DEVMODE`** (which lets a client
   delete any scanned image). This was #150's first position, "too much for a flag about what the UI offers"; #151
   reversed it the same day, with `CURATOR_DEVMODE=0` as the opt-out (#150, "What doesn't change"; #151, "DEVMODE").

## Decision

- Offer SingGuard policies only through `offeredPolicies()`, on `/curate` and `/darkroom`. It leaves out every
  `adult-*` name by prefix, so a new variant is hidden as soon as cortex ships it, unless `devMode()` is on (#150, #151).
- `DEVMODE=1` (`devMode()`) shows them all. Compose also passes it as `CURATOR_DEVMODE` and `ARGUS_DARKROOM_DEVMODE`
  (#151, #153), and proof's purge follows the same pattern (#229, PR #235). Each can be opted out with `=0`.
- Dev mode never loosens viewing, move, atlas bakes, quarry fetches, forge's read-only mode or NSFW; rejected and
  under-18 exposed frames can't be revealed or exported in it, and nothing deletes automatically (#153, "What stays as
  it was").
- A delete always takes the user's confirm, dev mode included: every deleting fetcher takes a `Confirmed` from
  `askConfirm` or the user's click (#262, PR #267).
- Checks: `curatorGuard.test.ts` covers the hidden policies; `repoRules.test.ts` fails if `devMode()` reaches anything
  but `offeredPolicies` (PR #264, from #255).

## Consequences

- Good: a policy under evaluation can't be picked by accident in a normal deployment (#150).
- Good: dev mode's reach is checked, not only described. Before PR #264, #255 listed this rule as UNENFORCED, with only
  the defaults tested.
- Bad: `DEVMODE=1` lets `/curate` delete any scanned image from disk unless `CURATOR_DEVMODE=0` is set (#151).
- Bad: scans that already ran still show hidden policies in the facet rail and on frames, as a record of what ran
  (#150).

## When to revisit

When curator's evaluation picks an adult policy, the reason given for hiding them (#150).

## Sources

- PR smk762/argus-studio#150 (`offeredPolicies()`, `DEVMODE`, the first `CURATOR_DEVMODE` position).
- PR smk762/argus-studio#151 (DEVMODE extended to curator and darkroom's picker).
- PR smk762/argus-studio#153 (dev-mode deletes, and what dev mode doesn't touch).
- smk762/argus-studio#229, PR #235 (proof purge in dev mode).
- smk762/argus-studio#262, PR #267 (`Confirmed` in every deleting fetcher).
- smk762/argus-studio#255, PR #264 (`repoRules.test.ts` dev-mode check).
- `CLAUDE.md` "Must never happen" (adult-policy, dev-mode and delete rows) and "Conventions & gotchas".
