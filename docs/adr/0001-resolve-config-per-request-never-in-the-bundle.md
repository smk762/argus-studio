---
status: proposed
date: 2026-07-18
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [config, deploy, frontend]
---

# 0001. Resolve config per request; never bake it into the client bundle

## Context and problem

`NEXT_PUBLIC_*` values were inlined into the client bundle by `next build`, so a published
`ghcr.io/smk762/argus-studio` image carried whatever API URLs were baked in at build time, and the runtime
`environment:` block of a deployment's compose was inert (#56, "Context"; #71, "Problem").

The public demo (smk762/argus-halo) needed one image it could configure at deploy time: baking a public domain into a
public image is wrong, and the demo host could not reconfigure it (#56, "Context"). The fix had to cover every
service's URL, not only curator's and lens's (#56, comment of 2026-07-20).

## Decision drivers

- One published image must deploy to any origin without a rebuild (#56, "Ask").
- The demo serves the frontend and its backends on one origin behind a reverse proxy (#56, "Context"; see
  [ADR-0002](0002-the-browser-calls-each-backend-directly.md)).
- Endpoint reads were scattered over four files, each with its own default (#71, "Approach").

## Considered options

1. **Runtime config injection.** The server reads the environment per request and hands it to the client before
   hydration. Chosen (#71); listed as option 2 in #56, which proposed a `window.__ENV__` or `/config.js`.
2. **Same-origin relative URLs when a URL is empty.** Option 1 in #56. Adopted alongside the first, not instead of it
   (#71, "Same-origin").

## Decision

- The root layout resolves the container's environment server-side and serializes it into `window.__ARGUS_ENV__`
  ahead of hydration; the client reads it back (#71, "Approach"). All routes render per request (#71).
- `runtimeConfig.ts` reads `process.env` through a computed key, so Next's inliner cannot bake a value in. A literal
  `process.env.NAME` in `src/` is a lint error, `NODE_ENV` and `staticDemo.ts`'s flag excepted
  (`frontend/eslint.config.mjs`; `CLAUDE.md` "Must never happen"; added by #264 for #255).
- Backends are reached only through the accessor functions in `curatorEnv.ts` (`lensUrl()`, `curatorUrl()`, ...), never
  module-scope consts, because config is not known when a module first evaluates on the client (#71, "Approach").
  Calling an accessor or `runtimeConfig()` at module scope is a lint error (`frontend/eslint.config.mjs`, #264).
- The release image takes no build-args and the Dockerfile has no `ARG` (`repoRules.test.ts`, #264; `CLAUDE.md`
  "CI / release").
- Variables were renamed `NEXT_PUBLIC_*` to `ARGUS_*`, with the old names kept as fallbacks (#71, "Naming"); the
  browser's API bases later became `ARGUS_<SERVICE>_BROWSER_URL` (#300).

## Consequences

- Good: one image deploys to a second origin with no rebuild; #71 verified an override, an empty (same-origin) URL and
  the mode switch from a container's environment ("Verification").
- Good: the precedence rules live in one pure resolver, `resolveRuntimeConfig`, which can be unit tested (#71).
- Bad: every app route became dynamic (#71, "Approach"). The static demo build cannot do this, so it returns a fixed
  demo config instead (`CLAUDE.md` "Static demo build").
- Bad: until #264 nothing but prose enforced the no-literal, no-build-arg and accessor rules (#255, "Rules in this repo").

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#56 (the problem, both options, the all-services comment).
- smk762/argus-studio#71 (runtime injection, accessor functions, renaming, same-origin).
- smk762/argus-studio#255, #264 (the ESLint rules and the build-arg check in `repoRules.test.ts`).
- smk762/argus-studio#300 (the `_BROWSER_URL` names).
- `CLAUDE.md` "Must never happen", "Conventions & gotchas" and "CI / release"; `frontend/eslint.config.mjs`.
