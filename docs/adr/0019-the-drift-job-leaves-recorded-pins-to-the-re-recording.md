---
status: accepted
date: 2026-12-27
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [wire, ci, demo, recordings]
---

# 0019. The wire-drift job leaves a recorded package's pin to its re-recording

## Context and problem

A package with a recorded demo sample keeps its wire pin and its recording on one `dev` commit
([ADR-0005](0005-generate-wire-types-from-schemas-pinned-at-dev.md), `demoRecordings.test.ts`). The daily job pulled
such a pin when its schema changed. That always failed the test, since re-recording needs a GPU host, and the job
pulls every moved pin together, so no other package's pin moved either. #389 stayed open and #387 stopped updating.

## Considered options

1. **Never pull a recorded package's pin in the daily job.** Chosen.
2. **Re-record each time the schema changes.** Rejected: it needs a GPU, and curator's `dev` can move again while the
   recording runs.
3. **Let the pin move without the recording.** Rejected: the recording and the types would describe different builds.

## Decision

- `wire-drift.yml` pulls only the pins of packages that have no entry in `frontend/schema/demo.json`.
- Its recordings job lists a recorded package that is behind in the "Demo recordings behind dev" issue, and says when
  its wire schema changed.
- A recorded package's pin moves by hand, in the PR that re-records its sample.

## Consequences

- Good: a recording that is behind no longer blocks the other packages' pins.
- Bad: when a recorded package's schema changes in a way Studio's code must follow, typecheck does not show it until
  someone runs `wire:pull` for that package.

## Sources

- #387, #389, #399.
