---
status: accepted
date: 2027-01-02
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [architecture, security, networking]
---

# 0021. Curator's thumbnails come through the studio's server, which adds the token

## Context and problem

argus-curator will ask for `ARGUS_CURATOR_API_TOKEN` on `GET /image` and `GET /thumb`, as it does on a write
(smk762/argus-curator#379, its ADR 0017). `/curate` shows each image with an `<img>` that names curator's `/thumb`
directly (ADR 0002). An `<img>` can't send a header, and the browser must never hold the token (ADR 0016), so against
that curator every tile would fail.

## Decision drivers

- The browser never holds a service token, in a URL included.
- The page has to work with today's curator, which ignores the token on a read, and with the next one.
- A server that adds a token must not hand curator's images to another site's page, nor give out more than `/curate`
  shows. Who can reach the studio's port is its real access boundary, as it is for writes (ADR 0016).

## Considered options

1. **Forward `GET /thumb` on the route that already forwards the writes.** Chosen.
2. **Forward every curator read.** Rejected: only the image routes need the token, and each read added is one more
   thing the studio's port gives out.
3. **Fetch each thumbnail from the page with a header.** Rejected: the page would have to hold the token.

## Decision

- `thumbUrl()` names `/api/svc/curator/thumb` on the studio's own origin. The route's `GET` forwards that one read
  with the token, under ADR 0016's rules for the target, the token and plain http. Any other `GET` is still `405`.
  `/image` is not forwarded, because no page here shows it.
- The query must hold exactly one `scan_id` and one `path`, and only those two go on.
- In a browser, only the studio's own page is answered. A same-origin `<img>` sends no `Origin`, so the route reads
  `Sec-Fetch-Site: same-origin`, or a same-origin `Referer` where the browser leaves that header out (plain http off
  localhost). With neither it is refused. This stops other sites' pages, not a script, which can send any header. The `Host` rule is the writes' (`ARGUS_STUDIO_TRUSTED_HOSTS`).
- It answers only with `ARGUS_CURATOR_UI_MODE=live`. In demo mode the page shows the bundled sample, so a public demo
  must not serve curator's files.
- Curator's status, body and content type come back unchanged, its under-18 blur and refusals included. The reply is
  `private, no-cache` (`no-store` if curator says so), so an image curator blocks later is not shown from a cache.
- This narrows ADR 0002 and ADR 0016 for this one read. Every other read still goes straight to its service.
- `route.test.ts` beside the route holds these rules.

## Consequences

- Good: thumbnails work whether or not curator asks for the token, and need no CORS.
- Bad: whoever can reach a live studio's port can fetch curator's thumbnails, even where curator's own port is closed to
  them. A script can send any header, and can learn a scan id and path from a scan it starts through the studio, so
  needing both is no limit. Only the studio's reach is, as it is for writes (ADR 0014, 0015).
- Bad: each thumbnail takes an extra hop through Node and is fetched again on each view.
- Bad: a studio whose curator is not the default one needs `ARGUS_CURATOR_URL`, and one opened by a DNS name needs
  `ARGUS_STUDIO_TRUSTED_HOSTS`, to show thumbnails as well as to write.

## When to revisit

When curator asks for the token on its other reads, or the studio gains its own login.

## Sources

- smk762/argus-curator#379 and its ADR 0017.
- ADR 0002, 0014, 0015, 0016 in this repo; `frontend/src/lib/serviceProxy.ts`.
