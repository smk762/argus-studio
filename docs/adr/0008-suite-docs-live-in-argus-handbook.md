---
status: accepted
date: 2026-11-14
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [docs, handbook, redirects, opsec]
---

# 0008. Suite docs live in argus-handbook; Studio's /docs keeps only captioning concepts

## Context and problem

Studio's `/docs` began as an interactive handbook: concept pages with live tool widgets, read from one shared content
source (#30). It then grew suite-wide pages: a "Setup and services" section with a moderation topic and 21 service
guides (#172, #195), and a "Packages" section importing each package's README and `docs/*.md` at its `dev` HEAD
(#170, #201).

Those pages describe the whole suite, not Studio's tools, and they were served from Studio's site (#203, "Hands
Studio's suite-wide docs to argus-handbook").

## Decision drivers

- The setup and package pages are suite-wide; the captioning concepts sit "next to the tool" (#203;
  smk762/argus-handbook README).
- Package docs must be imported at `dev` HEAD behind an opsec gate that refuses, never redacts, private IPs, home or
  server paths, emails and a denylist (#170, "Opsec gate"; #201).
- Old links must keep working (#203, "Redirects").

No fuller reasoning for the move is recorded.

## Considered options

Not recorded.

## Decision

- Setup and package docs live in smk762/argus-handbook, served at `https://docs.dragonhound.dev` (smk762/argus-handbook#1;
  #203). Studio removed its `/docs/setup/**` and `/docs/packages/**` routes, the service registry and the package
  importer (#203). #170 is superseded by #203 (#170, comment of 2026-11-15).
- Studio's `/docs` keeps its overview and the captioning concept pages (#203). A new setup or package page goes in the
  handbook, never under `src/app/docs/`; `handbook.test.ts` and `docsNav.test.ts` hold this (`CLAUDE.md` "Must never
  happen").
- The old prefixes redirect permanently to the handbook. `lib/handbook.ts` lists them; `next.config.ts` `redirects()`
  builds the server build's (Next answers 308) and `public/_redirects` the static demo's (301 on Cloudflare Pages);
  `lib/handbook.test.ts` checks that both cover the same prefixes (#203).
- Studio links handbook pages by absolute URL. The weekly `docs-links` job checks that a `docs.dragonhound.dev` anchor
  exists, and the handbook checks inbound anchors from its side (#204; smk762/argus-handbook#3).
- The opsec rules live only in `frontend/scripts/opsec.mjs`; `lib/docsOpsec.ts` re-exports them for the gate over
  Studio's own `/docs` sources (#201; #203, "Kept"). `docsOpsec.test.ts` checks they are not copied out (`CLAUDE.md`
  "Must never happen").

**2026-12-28:** the rules moved to argus-cortex's npm package, `@dragonhound/argus-cortex/opsec` (argus-cortex ADR-0021), and `frontend/scripts/opsec.mjs`
and `lib/docsOpsec.ts` are gone. `docsOpsec.test.ts` still gates Studio's own `/docs` sources.

## Consequences

- Good: one public home for the suite's setup and package docs, apart from the demo UIs (smk762/argus-handbook
  README).
- Good: Studio dropped the importer, its `docs:pull`/`docs:check` scripts, the docs-drift workflow and their
  dependencies (#203).
- Bad: Studio's concept pages depend on anchors in another site, so a link check runs on both sides (#204).

Related: generated wiki docs for the suite are also published only on dragonhound.dev
([argus-cortex ADR-0008](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md));
the handbook reserves `/wiki/` for them (smk762/argus-handbook#1).

## When to revisit

Not recorded.

## Sources

- smk762/argus-studio#30 (the interactive-docs epic).
- smk762/argus-studio#170, #201 (Packages import, opsec rules moved to `scripts/opsec.mjs`), #172, #195 (Setup and
  services).
- smk762/argus-studio#203 (the hand-off, redirects, what was kept) and #204 (anchor checks).
- smk762/argus-handbook#1 (the handbook's first version, its route map) and #3 (inbound anchors).
- smk762/argus-cortex `docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md`.
- `CLAUDE.md` "Must never happen" and "Conventions & gotchas" ("Suite docs live in argus-handbook").
