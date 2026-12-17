---
status: proposed
date: 2026-12-09
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [architecture, security, networking, config]
---

# 0016. Writes to token-guarded services go through the studio's server, which adds the token

## Context and problem

argus-cortex 0.20 gives lens, curator and forge a service token (argus-cortex ADR-0012): every write, any method but
GET, HEAD or OPTIONS, needs `Authorization: Bearer <token>`, a missing one is `401`, and with no token set a service
bound off loopback answers `503`. A container binds `0.0.0.0` inside, so every Docker deployment needs the token, even
one published on `127.0.0.1` (cortex ADR-0012 "Consequences"). Lens, curator and forge have this on `dev`
(smk762/argus-lens#242, smk762/argus-curator#287, smk762/argus-forge#97).

The studio's browser calls each backend itself (ADR 0002), so on a stack running those images every write from
`/`, `/curate` and `/forge` would fail. The suite rule is that browser code never holds a service token: a token in
the page is readable by any script on it and by anyone who opens the studio.

## Decision drivers

- The browser must never hold a service token (the suite's rollout of cortex ADR-0012).
- The default stack has no reverse proxy: the browser calls `http://localhost:810x` (ADR 0014), so "the deployment's
  proxy injects it" would leave the default stack unable to write.
- The studio already runs a per-request Next server (ADR 0001, ADR 0007); only the static demo has none, and it makes
  no writes (ADR 0006).
- A server that adds a token to whatever reaches it is a cross-site write target: a page in the operator's browser can
  send a simple POST, and a DNS-rebound page looks same-origin (ADR 0015).

## Considered options

1. **A route on the studio's server that forwards writes to lens, curator and forge with the token added.** Chosen.
2. **Document that the deployment's reverse proxy injects the header.** Fits ADR 0002 unchanged, but the default
   stack has no proxy, so it could not write at all.
3. **Ask the operator for the token in the page and keep it in session storage**, as `/gallery` does for quarry's
   fetch token (smk762/argus-studio#349). The token would then be in the browser, which the rollout rules out.
4. **Rewrite the requests in `src/proxy.ts` (Next's middleware).** No new route, but Next buffers a request body there
   and keeps only its first 10 MB by default (`proxyClientMaxBodySize`), which would cut off image uploads.

## Decision

- A write from the browser to lens, curator, forge or proof goes to `/api/svc/<service>/<path>` on the studio's own
  origin (`lensWriteUrl()`, `curatorWriteUrl()`, `forgeWriteUrl()`, `proofWriteUrl()` in `lib/curatorEnv.ts`). Reads
  stay direct, as in ADR 0002; the route exports no GET. Proof joined when it adopted the same token
  (smk762/argus-proof#247, #361); a service that adopts it later joins the same way.
- `app/api/svc/[service]/[...path]/route.server.ts` forwards it to the service's **server** URL, `ARGUS_<SERVICE>_URL`
  (compose: `http://argus-lens:8100` and so on), streaming the body both ways. The rules are in `lib/serviceProxy.ts`:
  - the token is read as argus-cortex `peers.peer_token` reads it: legacy names first (`LENS_API_TOKEN`), then
    `ARGUS_<SERVICE>_API_TOKEN`, from the environment only (Node can't read the suite file);
  - it is not sent over plain http to a host that is neither loopback nor in `ARGUS_PLAIN_HTTP_KEY_HOSTS`
    (`peer_auth_headers`); compose lists its four service names;
  - a write is forwarded only when its `Origin` is the request's own `Host` and that host is `localhost`, an IP
    address, or in `ARGUS_STUDIO_TRUSTED_HOSTS`, as argus-cortex `cross_site_refuse` decides, except that a missing
    `Origin` is refused too;
  - only the body's type, `Accept`, `Idempotency-Key` and `Last-Event-ID` go on; cookies and the browser's own
    `Authorization` don't.
- The route is a `route.server.ts`, which `next.config.ts` treats as a page extension only in the server build, so the
  static export (ADR 0006) has no route it cannot export.
- `writeGateCoverage.test.ts` fails a lens, curator, forge or proof write that doesn't go through its write base, and
  `serviceProxy.test.ts` holds the rules above.
- This narrows ADR 0002 for these services' writes; every other call, and every read, is unchanged.

## Consequences

- Good: the token stays on the server, and the default stack writes with no reverse proxy once `.env` sets the tokens.
- Good: the browser no longer needs CORS for those writes, and their replies' headers (forge's `Idempotent-Replayed`)
  are same-origin.
- Bad: the studio now has a server-side hop and proxy code, which ADR 0002 avoided. Anyone who reaches the studio's
  port and passes the origin check writes with the token: the studio's own reach (`FRONTEND_PUBLISH`, ADR 0014, or an
  authenticating proxy, ADR 0015) is what limits who can write.
- Bad: a token kept only in the suite file reaches the service but not the studio's server, so its writes get `401`;
  `.env` must carry it.
- Bad: a studio served under a DNS name (behind a reverse proxy, or the argus-halo demo) needs that name in
  `ARGUS_STUDIO_TRUSTED_HOSTS`, and its frontend needs `ARGUS_<SERVICE>_URL`.

## When to revisit

If the suite moves to per-caller credentials (cortex ADR-0012 "When to revisit"), or if the studio gains its own
login, when the proxy could forward the user's identity instead of one shared token.

## Sources

- argus-cortex ADR-0012 (`docs/adr/0012-services-bind-loopback-by-default-write-routes-need-a-service-token-off-loopback.md`).
- smk762/argus-lens#242, smk762/argus-curator#287, smk762/argus-forge#97 (the services' token checks).
- ADR 0001, 0002, 0006, 0007, 0014, 0015 in this repo; smk762/argus-studio#349 (quarry's fetch token).
- Next.js 16 `proxyClientMaxBodySize` (`node_modules/next/dist/docs`, the 10 MB body limit in the proxy file).
