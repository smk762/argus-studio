---
status: proposed
date: 2026-12-18
deciders: [smk762]
supersedes: [11]
superseded-by: []
tags: [safety, proof, config]
---

# 0017. Proof's purge does not follow DEVMODE

## Context and problem

[ADR 0011](0011-dev-mode-reaches-only-the-policy-list.md) sends `DEVMODE` on to proof's purge, with `PROOF_DEVMODE=0` as the opt-out. Proof's image allows every CORS origin and does not refuse a cross-site write ([ADR 0015](0015-loopback-stops-the-network-not-the-browser.md)). Compose used to set `ARGUS_PROOF_DEVMODE` from `PROOF_DEVMODE`, then `ARGUS_DEVMODE`, then `DEVMODE`, so `DEVMODE=1` opened purge whenever `PROOF_DEVMODE` was unset. A page in the operator's own browser can then purge stored reports.

## Decision drivers

- Audit pack `pack-argus-studio-e5f401b770`: an empty `PROOF_DEVMODE` must not inherit `DEVMODE`.
- Proof still has no cross-site check, so the suite-wide switch is a wider hole there than on curator or darkroom (ADR 0015).
- ADR 0011's opt-out only helps an operator who knows to set `PROOF_DEVMODE=0`.

## Considered options

1. **Compose sets `ARGUS_PROOF_DEVMODE` from `PROOF_DEVMODE` only, defaulting to `0`.** Chosen.
2. **Keep the fallthrough and rely on `.env.example`'s `PROOF_DEVMODE=0`.** Rejected: an env that sets only `DEVMODE` still opens purge.

## Decision

- `compose.yaml` sets `ARGUS_PROOF_DEVMODE: ${PROOF_DEVMODE:-0}`. `DEVMODE` and `ARGUS_DEVMODE` do not open proof's purge. An operator who wants it sets `PROOF_DEVMODE=1`.
- Curator and darkroom still follow `DEVMODE`, as ADR 0011 decided. The rest of that decision stands and is restated here so it stays in force: `offeredPolicies()` hides `adult-*` policies unless `devMode()` is on; dev mode never loosens viewing, move, atlas bakes, quarry fetches, forge's read-only mode or NSFW; a delete still takes the user's confirm.
- The README `DEVMODE` row and `.env.example` say purge is opt-in.

## Consequences

- Good: `DEVMODE=1` no longer lets a cross-site page purge proof.
- Bad: an operator who relied on `DEVMODE` to open purge must set `PROOF_DEVMODE=1`.
- ADR 0011's other rules are unchanged. This record replaces that ADR so the proof sentence does not stay in force beside them.

## When to revisit

When proof refuses cross-site writes, reconsider letting purge follow `DEVMODE` again.

## Sources

- Audit pack `pack-argus-studio-e5f401b770`.
- ADR 0011 (dev mode's reach, including proof's purge). ADR 0015 (proof's missing cross-site check).
- `compose.yaml` (`ARGUS_PROOF_DEVMODE`).
