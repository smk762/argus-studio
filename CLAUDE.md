# CLAUDE.md — argus-studio

This file holds only what no check catches. Rules a check enforces are in [INVARIANTS.md](INVARIANTS.md): a failing
test there names its row. Decisions and their reasons are in [docs/adr/](docs/adr/README.md); read the relevant one
before reversing a decision, and record a new one as a new ADR. How a module works is in its docstring. Human-facing
usage is in [README.md](README.md); `compose.yaml`'s comments are the source of truth on wiring and volumes.

## What this is

The Argus suite's **web UI + compose orchestration hub**: a Next.js frontend on **:3000** and a root `compose.yaml`
that runs the backends from published GHCR images (`compose.build.yaml` builds them from sibling checkouts). There is
no backend code here and no pip package. The frontend renders JSON fetched from the suite's HTTP services:

| Service | Port | UI surface |
|---|---|---|
| argus-lens | :8100 | `/` caption page |
| argus-curator | :8101 | `/curate` |
| argus-quarry | :8102 | `/gallery` (pool provenance) |
| argus-forge | :8103 | `/forge` (LoRA training configs) |
| argus-proof | :8104 | `/proof` (post-training eval + HITL) |
| argus-atlas | :8105 | `/atlas` (DEM → georeferenced fantasy-map PMTiles) |
| argus-darkroom | :8106 | `/darkroom` (guarded generation) |
| argus-survey | :8107 | footer link to argus-sightline (:3107); `survey` profile |
| argus-mask | :8109 | footer link to its viewer; `mask` profile |
| argus-puppet | :8220 | curator's pose stage calls it; footer link to its demo UI; `puppet` profile |

Those three profiles are not in `full`. Formerly `argus-vision-demo`: new references use `smk762/argus-studio`.

## Argus suite
<!-- argus-suite: keep this block; argus-ci checks for it -->
This repo is part of the Argus suite. The suite map below lists every sibling and what it owns; check it before
building something a sibling may already do. **On every release, update this repo's row and capabilities in
argus-cortex's SUITE.md** (a PR to argus-cortex in the same release).

@../argus-core/SUITE.md

Not checked out? Read https://github.com/smk762/argus-cortex/blob/dev/SUITE.md

## Must never happen

The rows a check enforces (which ADRs cite as `CLAUDE.md` "Must never happen") are all in INVARIANTS.md. These rows
have no check, or one that covers only part: close one with a check and move its row, first cell unchanged, to
INVARIANTS.md.

### Must never happen (gaps)

| Never | Enforced by |
|---|---|
| Layer `compose.train.yaml` on a public demo. It arms live forge training: the `-train` image, the GPU and `ARGUS_FORGE_READONLY=0` | **Partial**: `repoRules.test.ts` (only that file arms training, and no workflow layers it). For the deployed stack, argus-halo's `scripts/check-cloud-init.sh` (CI) refuses a `-train` image or a forge without `ARGUS_FORGE_READONLY=1`, and its `scripts/smoke-demo.py` probes the 403; both live in argus-halo, not here |
| Point Bombadil at a live backend | **Partial**: structural only. CI serves the static export; nothing refuses a change that points it elsewhere, and random clicks would press delete, purge and move |

## Layout

Everything is under `frontend/` (Next.js 16 App Router, React 19, Tailwind v4, light and dark themes). The repo root
holds only compose and env: `compose.yaml` gated by profiles, with `compose.gpu.yaml` (NVIDIA), `compose.train.yaml`
(live forge training) and `compose.build.yaml` as overrides. `src/lib/` has one thin fetch client per backend
(`*Api.ts`), plus `runtimeConfig.ts` and `curatorEnv.ts`. The browser calls each backend directly (ADR 0002), except
a write to lens, curator or forge: that goes to the studio's own `app/api/svc` route, which adds the service token so
the browser never holds it (ADR 0016, `lib/serviceProxy.ts`).

## Commands

```bash
# From frontend/:
npm run dev            # next dev on :3000
npm run lint           # eslint
npm run typecheck      # tsc --noEmit
npm test               # vitest run (unit tests: src/**/*.test.ts)
npm run wire:check     # fail if src/lib/generated drifts from schema/pins.json
npm run wire:pull      # fetch each pin at its dev HEAD (`-- curator` for one), record commit/version/sha256, regenerate

# From the repo root: the stack, by profile (README.md and compose.yaml list them all).
docker compose up                       # frontend only (demo mode, no backend)
docker compose --profile full up        # everything but darkroom, survey and mask
```

`node`/`npm` may not be on the dev host's PATH; the same commands run in the Dockerfile's base image, e.g. `docker run --rm -v "$PWD":/app -v studio-nm:/app/node_modules -w /app node:22.23.4-alpine sh -c "npm ci && npm test"` from `frontend/` (the named volume keeps the container's `node_modules` off the host's; the repo-root rules in `repoRules.test.ts` skip there, and run in CI).

`frontend` has no published image, so compose always builds it: re-run with `--build` after changing frontend source.
`up` does **not** re-pull an image already cached under a mutable tag; use `docker compose … pull`.

## Conventions & gotchas

- **Config is resolved per request, never baked into the client bundle**: ADR 0001, `lib/runtimeConfig.ts` (empty
  URL = same origin, path prefixes, `_BROWSER_URL` vs cortex's `_URL`) and `lib/curatorEnv.ts` (accessors are
  functions; gate a page on its own stage's mode).
- **Cross-origin means CORS.** A standalone backend must be started with `--cors`
  or the browser's request fails; in compose, widen each service's `*_CORS_ORIGINS` for a LAN or public origin.
- **The repo-root `.env` is read by `docker compose` only.** A host `npm run dev` reads `frontend/.env.local`.
- **The nonce CSP and the static CSP**: ADR 0007, `lib/csp.ts`, `src/proxy.ts`, `lib/trustedTypes.ts` and
  `scripts/csp.mjs`. Don't add inline scripts or third-party origins without updating the policy, and check a built
  page in a browser for `securitypolicyviolation` events.
- **Backend writes are gated in their client** (ADR 0003) and **a delete carries the user's yes** (ADR 0004,
  `lib/confirmed.ts`). Dev mode reaches only the policy list (ADR 0011).
- **Darkroom's browser decides nothing**: ADR 0010. A new record view joins `recordImages.test.ts`.
- **Wire types are generated**: ADR 0005, `lib/wire.ts`. Types that tolerate older servers or decide blurring
  (`ImageResult`, `NsfwResult`) stay hand-written on purpose.
- **The forge twins are checked against forge**: `components/curator/forgeParity.test.ts`'s header.
- **Suite docs live in argus-handbook**: ADR 0008, `lib/handbook.ts`. Link a handbook page by its absolute URL with
  the trailing slash.
- **Static demo build**: ADR 0006, `lib/staticDemo.ts`. New pages must render without a backend when `STATIC_DEMO` is
  set (recorded data + `<RecordedDemoNote>`, never a spinner or "unreachable").
- **Colours come from the Dragonhound `--dh-*` tokens** (`globals.css` explains the mapping; `vendor/dh/` is
  vendored). Text on a tint uses the `-ink` colour, never the fill, and an accent background takes
  `text-on-accent`, not `text-black` or `text-white`. One `<DemoBadge>` per page, in the header. Favicons are the
  suite-mark set from argus-cortex `brand/mark/favicon/`, copied unchanged (all rights reserved); the header mark
  stays the argus-studio mark in `frontend/brand/`.
- **The React Compiler lint rules are on.** A `set-state-in-effect` suppression is fine for an effect that only
  fetches, with the reason beside it. Declare a memoized value before any closure that uses it.
- **Tests cover `src/lib`'s pure logic, not components** (no DOM setup); a `*.test.ts` sits next to its module.
- **Inside compose, services use DNS names** (`http://argus-lens:8100`), never `localhost`. Forge and curator configs
  hold container paths (`/data/out`, `/data/images`): substitute `OUTPUT_DIR`/`DATASET_DIR` when running a forged
  `train.sh` on the host.
- **Modern Web Guidance.** Use Chrome's [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) skill (enabled in `.claude/settings.json`; a local copy installed with `npx -y modern-web-guidance@latest install --agent claude-code` in `frontend/` is gitignored): search it before writing UI, CSS animation or browser-API code in `frontend/`, and re-run `npx -y modern-web-guidance@latest legacy-scan frontend/src` after big changes.

## Branches

`dev` is the default branch and the base for every PR. The one exception is a PR stacked on another open PR into `dev`: it targets that PR's branch, then is retargeted to `dev` once its parent merges. Nothing is pushed to `dev` or `main` directly. A GitHub ruleset on each branch takes changes only through a PR whose `check`, `static-overflow` and `bombadil` checks pass. No review is needed, so a PR merges once CI is green. The rulesets also refuse force-pushes and deletion, and they bind admins too.

`main` moves only by a release PR from `dev`, merged with a merge commit. Its ruleset allows no other method, because squash or rebase would rewrite `dev`'s commits. So `main` is `dev` plus those merge commits (identical tree): leave them, and never merge `main` back into `dev`. Anything else on `main` that `dev` lacks is a mistake. The ruleset can't check where a PR into `main` comes from, so open one only from `dev`. **Before merging a `dev` → `main` PR, run `/code-review --fix` on it.** The fixes can't be pushed to `dev` itself: commit them on a branch, PR that into `dev`, and merge it on green, which updates the release PR. Then merge the release PR. A branch cut from `main` must be rebased or merged onto `origin/dev`, never the other way round.

## CI / release

`ci.yml`, `bombadil-nightly.yml` and `release.yml` explain their jobs in their comments (ADR 0012 for Bombadil).
Bombadil properties must hold on the static demo. Before tagging `v*`, move the release's entries into a dated section of
`CHANGELOG.md`, bump `frontend/package.json` (+ the two root `version` fields in `package-lock.json`) to match the
tag, and update this repo's row in argus-cortex's SUITE.md if the release changed a capability, port or UI pairing.
