---
status: proposed
date: 2026-11-12
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [security, csp, trusted-types]
---

# 0007. Serve a per-request nonce CSP, and run Trusted Types report-only first

## Context and problem

Studio had no Content-Security-Policy; it was the last substantial item of the Modern Web Guidance pass (#165,
"Refs #159"). The layout's inline config script "carries no CSP nonce… under a `script-src` policy this is blocked"
(#165). Two builds need a policy: the server build, where each deployment's config script differs (argus-studio#56),
and the static export, which has no server to mint nonces (`frontend/scripts/csp.mjs` header).

Trusted Types is the next step, but it "has the most breakage risk" (#165), and Next's runtime assigns plain strings
to `script.src` and `innerHTML`, "so enforcing would break it, and a pass-through policy protects nothing" (#198).

## Decision drivers

- Backend URLs are runtime config, so an allow-list for `connect-src` and the like "would have to track them"; scripts
  are "where XSS runs" (#165, "Deliberately not in this PR").
- The published image takes no build-args, so the mode is read per request (#165, citing #56).
- A static header "cannot carry a per-request nonce" (e0d109a, `CLAUDE.md`).
- Enforcing Trusted Types should rest on reports from real traffic (#223, "Step 3"; #224).

## Considered options

1. **Nonce + `'strict-dynamic'` script policy, built per request.** Chosen (#165).
2. **A full policy with `default-src`, `connect-src`, `img-src`.** Not taken: the URLs are runtime config (#165).
3. **Pin the policy in `next.config.ts` `headers()`.** Rejected: no per-request nonce (e0d109a).
4. **Enforce Trusted Types now.** Deferred for breakage risk; report-only first (#165, #198).
5. **A pass-through Trusted Types policy.** Rejected: "protects nothing" (#198; #223).
6. **A `default` policy that throws on a bad URL.** Rejected: it blocked even under report-only, so it returns `null`
   instead (#223, "Step 2").

## Decision

- `src/proxy.ts` mints a fresh nonce per request and passes it as `x-nonce`; `lib/csp.ts` builds
  `script-src 'nonce-…' 'strict-dynamic' 'report-sample'` with `object-src 'none'`, `base-uri 'none'`,
  `frame-ancestors 'none'` and `form-action 'self'` (#165). Inline scripts carry the nonce.
- `ARGUS_CSP=enforce` (default) `| report-only | off` is read per request through a computed `process.env` key (#165).
- Never pin the CSP in `next.config.ts` `headers()`; `repoRules.test.ts` checks this (e0d109a; ca6149f;
  `CLAUDE.md` "Must never happen").
- The static export gets a build-time policy from `frontend/scripts/csp.mjs`: a `<meta>` CSP per page with the sha256 of
  each inline script and `<style>`, plus `out/_headers` (#167). It has no Trusted Types (`csp.mjs` header; #198).
  Adding a script origin means updating that policy, as #279 did for Cloudflare's analytics beacon.
- Under `ARGUS_CSP=report-only` the server build adds `require-trusted-types-for 'script'`, and `lib/trustedTypes.ts`
  registers a `default` policy that admits only this origin's `/_next/static/chunks/*.js` and has no `createHTML`
  (#223). Enforce mode carries neither (#223).
- Never write HTML strings to the DOM (`innerHTML` and the like); ESLint enforces it (`CLAUDE.md` "Must never
  happen").

## Consequences

- Good: an injected un-nonced script or `onerror` handler was blocked in testing while the app's own scripts ran
  (#165, "Verified").
- Good: the dry run found Studio's own code hit no Trusted Types sink; both sinks were Next's chunk loading (#223).
- Bad: a reverse proxy or monitoring snippet that injects scripts is blocked by default; set `report-only` (#165,
  "Rollout note").
- Bad: Trusted Types is not enforced. Studio has nowhere to send reports, so violations show only in each visitor's
  console (#224, open; #198, open).

## When to revisit

Enforce Trusted Types once reports from real traffic are clean, which first needs `Reporting-Endpoints` and
`report-to` (#198, "Plan" step 3; #223, "Step 3"; #224).

## Sources

- smk762/argus-studio#165 and commit e0d109a (the nonce CSP, `ARGUS_CSP`, what was left out).
- smk762/argus-studio#167 and `frontend/scripts/csp.mjs` (the static export's hash CSP and `_headers`).
- smk762/argus-studio#198 (Trusted Types plan), #223 (the dry run), #224 (report collection).
- smk762/argus-studio#279 (an origin added to the static policy).
- smk762/argus-studio#255 and commit ca6149f (`repoRules.test.ts` and the ESLint rules).
- `CLAUDE.md` "Must never happen" and "Conventions & gotchas" (the nonce CSP and static CSP entries).
