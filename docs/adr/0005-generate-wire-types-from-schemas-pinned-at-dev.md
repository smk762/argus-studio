---
status: proposed
date: 2026-11-04
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [wire, types, schemas, ci]
---

# 0005. Generate wire types from schemas pinned at each package's dev commit

## Context and problem

Studio hand-mirrored the backends' types, "that's how the category drift and the stale `ScanPhase` happened" (#123).
The services already commit JSON schemas of their wire shapes, which cortex's `wire.py` says are "codegen'd against by
argus-studio" (#123).

The first pins were release tags (#123, "Ask"; #152). Nine days later the suite decided that "docs, demo data and
package versions must all be in sync at the tip of `dev`. Nothing is pinned to an old release" (#170, "Sync rule";
#169, "Conventions").

## Decision drivers

- Hand-mirrored types drifted from the servers (#123).
- Sync at the tip of `dev`, for wire types, demo data and docs alike (#169, #170).
- The check must run in CI with "no network or sibling checkout" (#152).
- Some types must tolerate older servers or decide blurring, which the schemas do not allow for (#152, "Kept by hand,
  and why").

## Considered options

1. **Generate from schemas pinned at each package's `dev` commit.** Chosen (#170, #205).
2. **Generate from schemas pinned at release tags.** The first version (#123, #152); replaced by the `dev` sync rule
   (#170, #205).
3. **Keep hand-mirroring.** The status quo that drifted (#123).

## Decision

- `frontend/src/lib/generated/` is generated with `json-schema-to-typescript` from the cortex, curator, forge and proof
  schemas committed under `frontend/schema/` (#152; cortex's taxonomy schema joined later, `frontend/schema/pins.json`).
  Never hand-edit it (`CLAUDE.md` "Must never happen").
- `pins.json` records each pin's `branch: dev`, commit, the package version at that commit, and a sha256 (#205).
- `npm run wire:check` (offline, in CI) fails if a generated file or a pinned schema drifts (#152).
  `npm run wire:pull [-- <service>]` fetches each pin at its `dev` HEAD and regenerates (#205).
- `.github/workflows/wire-drift.yml` runs daily. When a `dev` has moved, it pulls, runs the checks, and opens or
  updates a `chore/wire-sync` PR, or an issue if the checks fail, meaning Studio's code must follow the schema (#205;
  #259 is one such issue).
- `src/lib/wire.ts` holds `Filled<T, K>`, because the schemas mark fields with defaults optional though the services
  always send them, and compile-time checks that hand-written types still fit the server's payload (#152).
- Types that tolerate older servers or decide blurring, such as `ImageResult` and `NsfwResult`, stay hand-written on
  purpose (#152, "Kept by hand, and why").
- The forge twins (`curator/types.ts`, `curator/forgeDemo.ts`) hand-copy forge's heuristics and kohya emitter.
  `forgeParity.test.ts` checks them against `schema/forge-parity.json`, a `kind: "fixture"` pin that `wire:pull`
  fetches like a schema; the daily job re-pulls it too (#260).

## Consequences

- Good: a server's schema change reaches Studio as a passing sync PR or a named issue, not as silent drift (#205,
  #260).
- Good: `pins.json` and `frontend/schema/demo.json` share the `dev` commit, so the curator recording and its wire pin
  move together ([ADR-0006](0006-a-static-demo-export-replays-recordings.md); #207).
- Bad: a deployment running a released image can differ from the `dev` pins; compose defaulted the service tags
  to `latest` when this started (#152, "Not verified").
- Bad: the hand-written types and the forge twins still need their own checks (`wire.ts`, `forgeParity.test.ts`)
  (#152, #260).
- Bad: lens, atlas and quarry publish no schema, so their types stay by hand (#152).

## When to revisit

Not recorded. #152 notes that setting Pydantic's `json_schema_serialization_defaults_required` in the services would
remove most of `Filled`.

## Sources

- smk762/argus-studio#123 (the ask: generate, drift check).
- smk762/argus-studio#152 (generation, `wire:check`, `Filled`, the hand-kept types).
- smk762/argus-studio#169, "Conventions", and #170, "Sync rule" (sync at the tip of `dev`).
- smk762/argus-studio#205 (pins at `dev`, `wire:pull`, `wire-drift.yml`).
- smk762/argus-studio#207 (`demo.json` and the recordings tied to the pins).
- smk762/argus-studio#259 (a "Wire schema sync blocked" issue opened by the job).
- smk762/argus-studio#260 (forge parity fixture and `forgeParity.test.ts`).
- `CLAUDE.md` "Must never happen" and "Conventions & gotchas" ("Wire types are generated", "The forge twins are checked
  against forge").
