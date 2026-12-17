---
status: accepted
date: 2026-11-17
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [security, ux, frontend]
---

# 0004. A delete carries the user's confirmation to its client

## Context and problem

`CLAUDE.md` said a delete always takes the user's confirm, dev mode included, but nothing checked it: the confirm lived
in components, and the tests cover `src/lib` only (#262). The rule was listed as unenforced when the must-never table
was drawn up (#255, "Rules in this repo").

Delete and purge controls exist on `/curate` (delete selected, delete a cached scan, purge scans), `/darkroom` (remove
an image, purge a record, purge all) and `/proof` (purge a run, purge all runs) (#262).

## Decision drivers

- A new delete must not be able to skip the confirm (#267, "What changed").
- Dev mode loosens what may be deleted, never whether the user is asked (`CLAUDE.md` "Conventions & gotchas"; #262).
- A check should run on every PR (#262, "Options").

## Considered options

1. **Move the confirm into the client seam**: each destructive fetcher takes a required confirmation, so a call
   without one does not compile, and the coverage test requires it. Chosen as cheaper and checked on every PR (#262).
2. **A Bombadil property** on the static demo: no delete follows a click without a dialog. Not chosen: the demo sends
   no writes, so the controls would first have to exist there (#262, "Options").

## Decision

- Every fetcher that deletes or purges takes a `Confirmed` (`lib/confirmed.ts`) and calls `spendConfirmation` before
  its request (#267). At the time: curator `deleteCachedScan`, `deleteScanImages`, `purgeScans`; darkroom
  `removeImage`, `purgeRecord`, `purgeAll`; proof `purgeRun`, `purgeAllRuns` (#267).
- A `Confirmed` is minted only by `askConfirm(message)` (the browser's dialog) or `confirmedBy(event)` from a trusted
  click on a confirm button. It is good for one call; a forged or spent one throws `Unconfirmed` before any request
  (#267). Nothing else mints one, dev mode included (`CLAUDE.md` "Conventions & gotchas").
- `writeGateCoverage.test.ts` treats a fetcher as deleting when it sends a DELETE, its URL has a `/purge` or `/delete`
  segment, or its name says purge, delete or remove, and requires it to spend a confirmation before its fetch (#267).
  A write whose method the source does not name also needs one (#301, #310).

## Consequences

- Good: a deleting call without a confirmation fails typecheck; a forged or reused one fails `writeGates.test.ts`; a
  scripted `click()` fails `confirmed.test.ts` (#267, "What enforces it"). Users see the same questions as before (#267).
- Bad: a confirmation is spent even when the server then refuses the delete, so a retry asks again (#267).
- Bad: the click path into `confirmedBy` was covered only by typecheck and unit tests, not a browser against live
  backends (#267, "For the reviewer").
- `cancelScan` and forge's `cancelRun` stop work but delete nothing, so they take no confirmation (#267).

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#255 (the rule listed as unenforced).
- smk762/argus-studio#262 (the problem, the two options, the choice).
- smk762/argus-studio#267 (`lib/confirmed.ts`, the eight fetchers, the checks).
- smk762/argus-studio#301, #310 (unnamed-method writes need a `Confirmed`).
- `CLAUDE.md` "Must never happen" and "Conventions & gotchas".
