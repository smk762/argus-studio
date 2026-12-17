---
status: accepted
date: 2026-12-07
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [safety, compose, config]
---

# 0014. The backends bind to loopback by default

## Context and problem

Compose published lens, curator, quarry's server, forge, proof, atlas and survey on every interface (`"${LENS_PORT:-8100}:8100"`
binds `0.0.0.0`). None of them has authentication here: lens's `ARGUS_ADMIN_TOKEN` defaults to empty, and each service's
CORS allowlist stops only browsers, not a direct caller. Anyone on the network could caption or browse lens's `/data`,
export or purge, and with `DEVMODE=1` (which compose passes on to curator and proof, ADR-0011) delete scanned source
images (audit packs f998863541, d6ca9cdd7e). Darkroom, mask and puppet already bound to `127.0.0.1` with a `*_PUBLISH`
override.

The browser calls each backend directly (ADR-0002), so a studio opened from another machine needs the backends reachable
from that machine.

## Decision drivers

- No write-capable service without authentication should be reachable from the network unless the operator chooses it.
- One pattern for every backend, the one darkroom, mask and puppet already use.
- An existing `.env` that sets `*_PORT` keeps choosing the port.

## Considered options

1. **Bind every backend to `127.0.0.1`, with a `*_PUBLISH` override.** Chosen.
2. **Keep `0.0.0.0` and document the exposure.** That leaves every LAN stack open by default, which is what the audit
   flagged.
3. **Stop `DEVMODE` from reaching curator and proof.** That narrows the delete but leaves captioning, exports and purges
   open, and would reverse ADR-0011's choice.

## Decision

- Lens, curator, quarry's server, forge, proof, atlas and survey publish on
  `${<SERVICE>_PUBLISH:-127.0.0.1:${<SERVICE>_PORT:-<port>}}`. Set `LENS_PUBLISH=0.0.0.0:8100` (or a LAN address) to
  open one, or put the backends behind a reverse proxy on the compose host.
- The UIs (the frontend on 3000, sightline on 3107) keep their bindings: they only serve pages.
- `DEVMODE`'s cascade stays as ADR-0011 records it. Loopback is what limits who can reach the routes it unlocks.

## Consequences

- Good: a default stack can't be reached from the network, and the backends follow one pattern.
- Bad: breaking for a stack opened from another machine. It needs each `*_PUBLISH`, or a proxy, before it pulls this.
  The CHANGELOG, README and `.env.example` say so.

## When to revisit

When the backends get authentication of their own, so binding to the network no longer means anyone can write.

## Sources

- Audit packs pack-argus-studio-f998863541 and pack-argus-studio-d6ca9cdd7e; PR smk762/argus-studio#343.
- ADR-0002 (the browser calls each backend directly), ADR-0011 (dev mode and `CURATOR_DEVMODE`).
- `compose.yaml` (darkroom's, mask's and puppet's `*_PUBLISH`), README "Configuration".
