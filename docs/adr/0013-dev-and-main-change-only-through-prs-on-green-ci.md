---
status: proposed
date: 2026-12-02
deciders: [smk762]
supersedes: []
superseded-by: []
tags: [git, process, ci, release]
---

# 0013. `dev` and `main` change only through PRs on green CI

## Context and problem

This builds on argus-cortex's
[ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md):
`dev` is the default branch and `main` only takes releases. That rule came from this repo, after `main` and `dev`
drifted apart: PRs had been opened against both, and `main` had a direct push that duplicated a `dev` commit (PR #168).
PR #168 wrote the first *Branches* section: every PR targets `dev`, and `main` only fast-forwards to `dev`. PR #178 then
allowed a release PR's merge commit to stay on `main`.

Both were written rules only. ADR-0005 records the gap: a direct push to `main` "is caught after the fact rather than
refused; refusing it needs branch protection". When `bombadil` became a required check on 2026-12-02, it was set as
branch protection on `dev` only, with admins not enforced (#241, comment of 2026-12-02).

## Decision drivers

- Refuse a direct push rather than catch it after the fact (cortex ADR-0005, "Consequences").
- What lands on `dev` must be tested: CI once ran only on pushes to `main` (PR #168).
- Squash or rebase merges into `main` would rewrite `dev`'s commits (`CLAUDE.md` "Branches").

## Considered options

Not recorded.

## Decision

- GitHub rulesets on `dev` and `main` take changes only through a PR whose `check`, `static-overflow` and
  `bombadil / bombadil` checks pass. No review is required, so a PR merges once CI is green. No force-push or deletion,
  and no bypass actors, admins included (PR #317; `CLAUDE.md` "Branches").
- `main` takes merge commits only, so it stays `dev` plus release merge commits with an identical tree; never merge
  `main` back into `dev` (PR #317; `CLAUDE.md` "Branches").
- The old fast-forward release (`git push origin origin/dev:main`) is gone; the ruleset refuses it (PR #317).
- Two rules the rulesets can't check, stated in `CLAUDE.md`: open a PR into `main` only from `dev`, and run
  `/code-review --fix` on a `dev` → `main` release PR before merging it. The fixes reach `dev` through their own PR,
  which updates the release PR (PR #317; `CLAUDE.md` "Branches").
- `CLAUDE.md`'s *Must never happen* table names the rulesets as the check (PR #317).

## Consequences

- Good: a push outside a PR, a merge on red CI, or a squash into `main` is refused, not caught later (PR #317).
- Bad: CI is the only gate on a merge; there is no review requirement (PR #317).
- Gap: neither the PR's source branch nor the `/code-review --fix` step is enforced; both rest on `CLAUDE.md` (PR #317).

## When to revisit

Not recorded.

## Sources

- argus-cortex ADR-0005, "`dev` is the default branch; `main` only takes releases" (smk762/argus-cortex,
  `docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md`).
- PR smk762/argus-studio#168 (the divergence, the first Branches section, CI on `dev`).
- PR smk762/argus-studio#178 (release merge commit allowed on `main`).
- smk762/argus-studio#241, comment of 2026-12-02 (the earlier branch protection).
- PR smk762/argus-studio#317 (the rulesets and the `/code-review --fix` step).
- `CLAUDE.md` "Branches" and "Must never happen" (rulesets row).
