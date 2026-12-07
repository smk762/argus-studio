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
- `DEVMODE`'s cascade stays as ADR-0011 records it. Loopback limits which *machines* reach the routes it unlocks.
  It does not stop a page in the operator's own browser from sending a request to `127.0.0.1` (a simple `POST`
  needs no preflight), or from rebinding its own name to `127.0.0.1`. Lens, curator, forge and darkroom refuse both
  through argus-cortex's `cross_site_refuse` (an untrusted `Origin` on a write, and a `Host` outside the trusted
  list). Proof and atlas have no such check yet: proof's `POST /purge` takes only a JSON body, which a cross-site
  `text/plain` form can send. That gap is theirs to close, not compose's; until it is, the README says to keep
  `DEVMODE` off while browsing other sites with proof running.
- A studio opened from another machine has two supported setups (README, "Opening the studio from another
  machine"). On an untrusted network: one authenticating reverse proxy on the compose host fronts the frontend and
  every backend the studio uses, each under a path prefix, with every `ARGUS_*_BROWSER_URL` set to its prefix and
  every `*_PUBLISH` left on loopback. On a trusted LAN: each `*_PUBLISH` on the host's LAN address, each
  `ARGUS_*_BROWSER_URL` at that address and port, and the studio's origin in each `*_CORS_ORIGINS`.

## Consequences

- Good: a default stack can't be reached from the network, and the backends follow one pattern.
- Bad: breaking for a stack opened from another machine. It needs one of the two setups above before it pulls
  this. The CHANGELOG, README and `.env.example` say so.
- Bad: loopback is no defence against the operator's own browser. Where a backend lacks the cross-site check, the
  check is the fix, in that backend.

## When to revisit

When the backends get authentication of their own, so binding to the network no longer means anyone can write.

## Sources

- Audit packs pack-argus-studio-f998863541 and pack-argus-studio-d6ca9cdd7e; PR smk762/argus-studio#343. The
  browser-request and remote-setup amendments: audit packs pack-argus-studio-9f3ed2c865 and
  pack-argus-studio-12c0f97114.
- argus-cortex `cross_site_refuse` (the shared Origin and Host check).
- ADR-0002 (the browser calls each backend directly), ADR-0011 (dev mode and `CURATOR_DEVMODE`).
- `compose.yaml` (darkroom's, mask's and puppet's `*_PUBLISH`), README "Configuration".
