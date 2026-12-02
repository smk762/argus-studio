---
status: accepted
date: 2026-07-21
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [security, capabilities, frontend]
---

# 0003. Gate every backend write in its API client, not its component

## Context and problem

Backends advertise what they permit in `/health`, and the UI reads it through a tri-state capability layer
(`lib/capabilities.ts`). After #74 that layer was enforced at exactly two points, `ProofBoard.tsx` and
`ExportPanel.tsx`; every other write (`submitHitl`, `runEvalStream`, `exportSelectionStream`, `forgeConfig`) was sent
unconditionally (#75, "Context").

Because the gate was per component and opt-in, any new caller (a bulk action, a retry, a second page rendering the
same component) would send the write ungated and render a raw 403, the dead-button / post-commit-403 class the layer
existed to remove. Two components in #74 had already disagreed on whether the gate was mandatory (#75, "Problem").

## Decision drivers

- Coverage should come by construction, not from every author remembering (#75, "Proposal").
- The `lib/*Api.ts` clients are the only shared choke point: there is no middleware, route handler or rewrite (#75,
  "Proposal"; [ADR-0002](0002-the-browser-calls-each-backend-directly.md)).
- The tri-state derivation was re-hand-rolled per component (#75, "Proposal").

## Considered options

1. **Gate in each client's write fetcher.** Chosen (#75, "Proposal"; #99).
2. **Keep the per-component gates.** Left in place for the #74 fix because it was correct for the call sites then, but
   it does not cover new callers (#75, "Problem", "Not in scope").
3. **A shared `useCapabilities()` context.** Rejected earlier in #66's scope note, as cited by #75; the reasoning is not
   restated there.

## Decision

- Each `lib/*Api.ts` keeps a `healthMemo` of its service's last `/health`, refreshed by its `get*Health` and fetched on
  demand otherwise. Each write fetcher calls `requireCapability(...)` before its request, which throws
  `CapabilityRefused`, an ordinary `Error`, so callers' existing error spans render it (#99).
- It fails safe: an unreachable `/health` refuses (#99).
- Components still read the `allows*` helpers to disable controls up front, but the client guarantees a refused write
  never reaches the wire (`CLAUDE.md` "Conventions & gotchas").
- A new write fetcher needs the guard or an entry in `writeGateCoverage.test.ts`'s `UNGATED` list with its reason;
  `writeGates.test.ts` proves the known gates refuse (`CLAUDE.md` "Must never happen").

## Consequences

- Good: no component changes were needed, and a refused write's request is never sent (#99, tests in
  `writeGates.test.ts`).
- Bad: a write the server advertises no flag for cannot be gated, such as lens captioning (#99) and curator uploads;
  `UNGATED` records each as a gap upstream, not a licence (`writeGateCoverage.test.ts`).
- Bad: `writeGates.test.ts` listed known writers only, so a new fetcher was not caught (#255); #264 added
  `writeGateCoverage.test.ts` to find every non-GET fetcher. Audit fixes made it stricter: the last `method` wins, and
  writers in object and class members, wrapped functions, default exports and at top level are found (#310, #301).

## When to revisit

Not recorded. `UNGATED` says an entry goes when its server grows a flag (`writeGateCoverage.test.ts`).

## Sources

- smk762/argus-studio#74, #75 (the two enforcement points, the problem, the proposal).
- smk762/argus-studio#99 (`healthMemo`, `requireCapability`, `CapabilityRefused`, the gated writes).
- smk762/argus-studio#255, #264 (the coverage test).
- smk762/argus-studio#301, #310 (coverage test hardening).
- `CLAUDE.md` "Must never happen" and "Conventions & gotchas"; `frontend/src/lib/writeGateCoverage.test.ts`.
