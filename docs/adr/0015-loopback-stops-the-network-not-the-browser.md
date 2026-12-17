---
status: proposed
date: 2026-12-07
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [safety, compose, config]
---

# 0015. Loopback stops the network, not the operator's browser; a remote studio uses one of two setups

## Context and problem

ADR-0014 binds the backends to `127.0.0.1` and keeps `DEVMODE`'s cascade, on the grounds that "loopback is what limits
who can reach the routes it unlocks". That holds for other machines, but not for a page open in the operator's own
browser. That page can send a request to `http://127.0.0.1:<port>`: a simple `POST` (a form, or `fetch` with a
`text/plain` body) needs no CORS preflight, and CORS hides only the response. The page can also rebind its own host
name to `127.0.0.1`, so the browser treats the backend as same-origin (audit pack 9f3ed2c865).

Lens, curator, forge and darkroom already refuse both: argus-cortex's `cross_site_refuse` rejects a write whose `Origin`
isn't trusted, and a request whose `Host` isn't in the trusted list. Proof and atlas don't. Proof's `POST /purge` and
`POST /purge/{run_id}`, which `DEVMODE` unlocks, need only the JSON body `{"confirm": "purge"}`, and Starlette parses
that from a `text/plain` request.

ADR-0014 also left a studio opened from another machine without a defined setup (audit pack 12c0f97114). The browser
calls each backend itself (ADR-0002), so with the backends on loopback a remote browser loads the pages, but every API
call goes to its own machine's loopback.

## Decision drivers

- A defence is only worth what the weakest backend that `DEVMODE` unlocks provides.
- The fix for a missing server-side check belongs in that server, not in compose (cortex ADR-0002).
- An operator opening the studio remotely needs one documented path per kind of network, not a hint.

## Considered options

1. **Record what loopback does and doesn't stop, leave the server-side check to each backend, and document two remote
   setups.** Chosen.
2. **Stop `DEVMODE` from reaching proof until proof has the check.** That reverses ADR-0011's suite-wide switch for
   one service. `PROOF_DEVMODE=0` already gives an operator that choice.
3. **Put a Studio-run proxy in front of every backend, adding the check there.** That reverses ADR-0002, and gives
   Studio a server-side layer it has avoided on purpose.

## Decision

- Loopback limits which machines reach a backend. It is not a defence against the operator's own browser. That
  defence is each backend's own cross-site check (`cross_site_refuse`). Proof and atlas need it, and the change is
  theirs to make. Until it lands, the README says to keep `DEVMODE` off while browsing other sites with proof
  running.
- A studio opened from another machine uses one of two setups (README, "Opening the studio from another machine"):
  - **Untrusted network.** One authenticating reverse proxy on the compose host fronts the frontend and every backend
    the studio uses, each under a path prefix. Every `ARGUS_*_BROWSER_URL` is set to its prefix, and every `*_PUBLISH`
    stays on loopback. Same origin, so no CORS change.
  - **Trusted LAN.** Each `*_PUBLISH` is on the host's LAN address, each `ARGUS_*_BROWSER_URL` points at that address
    and port, and the studio's origin is in each `*_CORS_ORIGINS`. `DEVMODE` is never set on such a stack.

## Consequences

- Good: ADR-0014's rationale no longer overstates what loopback protects, and a remote studio has a defined setup.
- Bad: until proof and atlas refuse cross-site writes, a hostile page can purge proof's reports on a dev-mode stack.
  The README warns about it; it does not prevent it.

## When to revisit

When proof and atlas refuse cross-site writes, drop the README's warning. When the backends get authentication of
their own, revisit this together with ADR-0014.

## Sources

- Audit packs pack-argus-studio-9f3ed2c865 and pack-argus-studio-12c0f97114.
- ADR-0002 (the browser calls each backend directly), ADR-0011 (dev mode), ADR-0014 (loopback by default).
- argus-cortex `cross_site_refuse`. argus-proof `server/app.py` (`_require_confirm`, `POST /purge`).
