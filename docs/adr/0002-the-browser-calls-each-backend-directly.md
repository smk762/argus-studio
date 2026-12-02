---
status: proposed
date: 2026-04-17
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [architecture, networking, cors, config]
---

# 0002. The browser calls each backend directly; Studio has no API proxy

## Context and problem

Studio renders JSON from several backend services, each in its own repo and on its own port (`CLAUDE.md` "What this
is"). Its first commit already had the page `fetch` the captioning API at a URL from the environment, with no proxy in
`next.config.ts` (753f915). No source records that a proxy was weighed; the practice was written down as a rule when
`CLAUDE.md` was added: "There is **no Next API-proxy layer**: the browser calls each backend directly (cross-origin),
so the backends must send CORS headers" (#82).

Calling cross-origin means each backend must allow the page's origin. The curator image's default `--cors` permits
only `http://localhost:3000`, so a LAN or public origin must be configured (4dccffc, for #51); a UI browsed from
another machine failed CORS on curator and forge until compose forwarded their `*_CORS_ORIGINS` (#87).

## Decision drivers

- The public demo serves the frontend and backends on one origin behind a reverse proxy, so absolute per-service URLs
  are not needed there (#56, "Context").
- Several services share paths such as `/health`, `/folders` and `/thumb`, so at most one can live at an origin's root
  (#82; `CLAUDE.md` "Conventions & gotchas").
- From cortex 0.16, `ARGUS_<SERVICE>_URL` names a service's **server** URL suite-wide; one name carrying both meanings
  hands the frontend a server URL (#300; smk762/argus-cortex#209).

## Considered options

Not recorded. #75 notes in passing that there is no `middleware.ts`, no `app/**/route.ts` and no rewrites
("Proposal"), but does not weigh adding one.

## Decision

- The browser calls each backend at its own base URL. Backends must send CORS headers; compose sets each image's
  default and widens it through `*_CORS_ORIGINS` (#82, #87, #96).
- An explicitly empty base URL means the page's own origin, so clients build relative paths for a reverse proxy; unset
  means the localhost dev default (#71, "Same-origin"). A path prefix such as `/api/curator` puts more than one backend
  behind one origin (#82).
- The browser's API bases are `ARGUS_<SERVICE>_BROWSER_URL`, and a link to a service's own UI is
  `ARGUS_<SERVICE>_UI_URL`. Studio never reads cortex's `ARGUS_<SERVICE>_URL` for the browser; an old name is still
  accepted only when its value is a path, with a deprecation warning (#300).

## Consequences

- Good: no server hop or proxy code in Studio, and one origin works behind any reverse proxy (#56, #71).
- Bad: every standalone backend must be started with `--cors`, or the browser's request fails (`CLAUDE.md` "Conventions
  & gotchas"; #87).
- Bad: #300 was breaking for anyone who set the old names, and an empty old name no longer means same origin (#300,
  "Old names").
- There is no server-side seam for checks, so write gates live in the browser's API clients
  ([ADR-0003](0003-gate-every-backend-write-in-its-client.md); #75, "Proposal").

## When to revisit

Not recorded.

## Sources

- Commit 753f915 (first frontend: direct `fetch` to an env URL, no proxy).
- smk762/argus-studio#82 (`CLAUDE.md` states the rule, same origin and path prefixes).
- Commit 4dccffc (#51), smk762/argus-studio#87, #96 (CORS origins in compose).
- smk762/argus-studio#56, #71 (same origin behind a reverse proxy; empty vs unset).
- smk762/argus-studio#75, "Proposal" (no middleware, route handlers or rewrites).
- smk762/argus-studio#300; smk762/argus-cortex#209 (browser vs server URL names).
- `CLAUDE.md` "Layout" and "Conventions & gotchas".
