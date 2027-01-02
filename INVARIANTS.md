# INVARIANTS.md — argus-studio

Each row is a rule of this repo and the check that keeps it: a failing test, lint rule or CI job names its row
here. [CLAUDE.md](CLAUDE.md) keeps only what no check catches, including the rows a check covers only in part.

| Never | Enforced by |
|---|---|
| Arm training from `compose.gpu.yaml`, `compose.yaml` or `.env.example` | `repoRules.test.ts` |
| Run an Argus service from `compose.yaml` without its suite directory labels (`argus.peer`, `argus.service`, `argus.health`, `argus.port`, plus `ARGUS_PEER`), or label a UI, a job or a third-party image | `repoRules.test.ts` (every service is in its labelled or unlabelled list) |
| Read a literal `process.env.NAME` in `src/` (only `NODE_ENV`, and `staticDemo.ts`'s one flag) | ESLint `no-restricted-syntax` (`eslint.config.mjs`) |
| Give the release image a build-arg or the Dockerfile an `ARG` | `repoRules.test.ts` |
| Give a container a renamed setting under its old name, default a service's tag to a release from before its rename (which ignores the new name), or drop the old `.env` name's fallback | `repoRules.test.ts` |
| Mount the suite file into forge, survey or quarry, or the trainer's cache where its user can't write | `repoRules.test.ts` |
| Give curator an old setting name, drop an old `.env` name's fallback, or put its caches under `/root`, which its user cannot enter | `repoRules.test.ts` |
| Publish a `compose.yaml` port on every interface by default (each is `${NAME_PUBLISH:-127.0.0.1:…}`, the frontend and sightline included) | `repoRules.test.ts` |
| Tell operators to make the GPU lock directory world-writable (`-m 1777`) in compose, `.env.example` or README | `repoRules.test.ts` |
| List the wire-drift PR's changed schemas before staging them, so new files go unnamed | `repoRules.test.ts` |
| Call a `curatorEnv.ts` accessor or `runtimeConfig()` at module scope | ESLint `no-restricted-syntax` (`eslint.config.mjs`) |
| Send a backend write that its client did not gate | `writeGateCoverage.test.ts` finds every non-GET fetcher in `lib/*Api.ts`; `writeGates.test.ts` proves the known ones refuse |
| Offer curator's `adult-*` SingGuard policies outside dev mode | `curatorGuard.test.ts` |
| Let dev mode loosen viewing, move, bakes, fetches or NSFW | `repoRules.test.ts` (`devMode()` reaches only `offeredPolicies`) |
| Delete without the user's confirm | Typecheck: every fetcher that deletes takes a `Confirmed` (`lib/confirmed.ts`), minted only by `askConfirm` or the user's own click. `writeGateCoverage.test.ts` finds the deleting fetchers; `writeGates.test.ts` proves a forged or spent one sends nothing |
| Render a darkroom image for a deleted, omitted, refused or failed record, or a removed one | `components/darkroom/recordImages.test.ts` renders every view for every fixture record and reads the markup; `lib/darkroom/outcome.test.ts` pins `hasImage()`; Bombadil `darkroomWithholdsImages` checks the pages it reaches |
| Compare a darkroom score to a threshold or infer a policy's mode from its name in the browser | ESLint `no-restricted-syntax` (`eslint.config.mjs`, darkroom paths) |
| Use a raw hex colour (`-[#…]`) or a Tailwind palette class (`text-red-500`, etc.) instead of a `--dh-*` theme token | ESLint `no-restricted-syntax` (`eslint.config.mjs`) |
| Push to `dev` or `main` outside a PR, merge one on red CI, or merge into `main` other than by a merge commit | GitHub rulesets on both branches (`check`, `static-overflow`, `bombadil` required; no bypass) |
| Paste a step output, an input or event text into a workflow's `run:` script (only fixed `github` values; the rest go through `env:`) | `repoRules.test.ts` (`runExpressions`) |
| Deploy a `v*` tag to production without a passed `ci.yml` run on the tagged commit | `repoRules.test.ts` (the deploy job's gate step precedes its checkout) |
| Hand-edit `src/lib/generated/` or pinned fixture copies (`schema/forge-parity.json`, `src/lib/darkroom/fixture/`) | CI `npm run wire:check` (`ci.yml`) |
| Forward a read but curator's `/thumb` through `app/api/svc`, answer it for another site's page or in demo mode, or let curator's token into a URL, a reply or the log | `app/api/svc/[service]/[...path]/route.test.ts`; `curatorApi.test.ts` (`thumbUrl`) |
| Leave dead exports or unused source files in `frontend/src/` | CI `npm run knip` (`ci.yml`) |
| Hand-edit `frontend/vendor/dh/` | CI `dh-shared` job, `dhShared.test.ts` |
| Hand-edit recorded demo output, or move curator's wire pin without its recording | `demoRecordings.test.ts` |
| Publish a `/docs` page the opsec gate refuses, or gate it with rules other than argus-cortex's `@dragonhound/argus-cortex/opsec` | `docsOpsec.test.ts` |
| Ship an inline script without the nonce, or loosen the policy | `csp.test.ts`, `trustedTypes.test.ts`, CI `static-overflow` (CSP violations on the export) |
| Write an HTML string to the DOM (`innerHTML` and the like) | ESLint `no-restricted-syntax` (`eslint.config.mjs`) |
| Pin the CSP in `next.config.ts` `headers()` | `repoRules.test.ts` |
| Add a setup or package page under `src/app/docs/` | `handbook.test.ts` (the moved prefixes redirect), `docsNav.test.ts` |
| Drop the Argus suite block above, or this repo's SUITE.md row | CI `suite.yml` |
| Pin a lens image older than 0.18, which leaves `/admin/unload` open without `ARGUS_ADMIN_TOKEN`, or let compose, `.env.example` and README name different `LENS_TAG`s | `repoRules.test.ts` |
