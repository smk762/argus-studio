# Architecture decision records

argus-studio's own decisions, one per file, in the MADR format that
[cortex ADR-0001](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0001-record-architecture-decisions.md) sets
out. Suite-wide decisions live in [argus-cortex's `docs/adr/`](https://github.com/smk762/argus-cortex/tree/dev/docs/adr);
Studio's records build on these:

- [cortex ADR-0002](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0002-share-code-through-cortex-and-talk-over-http.md):
  share code through argus-cortex; talk across repos over HTTP.
- [cortex ADR-0005](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0005-dev-is-the-default-branch-main-only-takes-releases.md):
  `dev` is the default branch; `main` only takes releases.
- [cortex ADR-0006](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0006-ci-through-argus-ci-reusable-workflows-pinned-at-v1.md):
  CI through argus-ci's reusable workflows, pinned at `@v1`.
- [cortex ADR-0008](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0008-dragonhound-dev-is-the-only-public-copy-of-the-docs.md):
  dragonhound.dev is the only public copy of the generated docs.

Start a new record from [`0000-template.md`](0000-template.md) with the next free number, and add it to this table. An
accepted ADR is never edited: a change of mind is a new ADR that supersedes it, and only the old one's `status` and
`superseded-by` change.

The records below were backfilled from `CLAUDE.md` and merged PRs (#318, #320), and accepted by smk762.

| ADR | Title | Status | Date |
|---|---|---|---|
| [0001](0001-resolve-config-per-request-never-in-the-bundle.md) | Resolve config per request; never bake it into the client bundle | accepted | 2026-07-18 |
| [0002](0002-the-browser-calls-each-backend-directly.md) | The browser calls each backend directly; Studio has no API proxy | accepted | 2026-04-17 |
| [0003](0003-gate-every-backend-write-in-its-client.md) | Gate every backend write in its API client, not its component | accepted | 2026-07-21 |
| [0004](0004-a-delete-carries-the-users-confirmation.md) | A delete carries the user's confirmation to its client | accepted | 2026-11-17 |
| [0005](0005-generate-wire-types-from-schemas-pinned-at-dev.md) | Generate wire types from schemas pinned at each package's `dev` commit | accepted | 2026-11-04 |
| [0006](0006-a-static-demo-export-replays-recordings.md) | Publish the public demo as a static export that replays recordings | superseded | 2026-11-13 |
| [0007](0007-a-per-request-nonce-csp-and-trusted-types-report-only-first.md) | Serve a per-request nonce CSP, and run Trusted Types report-only first | accepted | 2026-11-12 |
| [0008](0008-suite-docs-live-in-argus-handbook.md) | Suite docs live in argus-handbook; Studio's `/docs` keeps only captioning concepts | accepted | 2026-11-14 |
| [0009](0009-link-to-standalone-uis-rather-than-duplicate-them.md) | Link to each package's standalone UI rather than duplicate it | accepted | 2026-11-15 |
| [0010](0010-darkrooms-browser-decides-nothing.md) | Darkroom's browser decides nothing: every verdict and image rule comes from the record | accepted | 2026-11-06 |
| [0011](0011-dev-mode-reaches-only-the-policy-list.md) | Dev mode reaches only the policy list, and never skips a delete's confirm | superseded | 2026-11-07 |
| [0012](0012-property-test-the-static-export-with-bombadil.md) | Property-test the static demo export with Bombadil, never a live backend | accepted | 2026-11-15 |
| [0013](0013-dev-and-main-change-only-through-prs-on-green-ci.md) | `dev` and `main` change only through PRs on green CI | accepted | 2026-12-02 |
| [0014](0014-backends-bind-to-loopback-by-default.md) | The backends bind to loopback by default | accepted | 2026-12-07 |
| [0015](0015-loopback-stops-the-network-not-the-browser.md) | Loopback stops the network, not the operator's browser; a remote studio uses one of two setups | accepted | 2026-12-07 |
| [0016](0016-writes-to-token-guarded-services-go-through-the-studio-server.md) | Writes to token-guarded services go through the studio's server, which adds the token | accepted | 2026-12-09 |
| [0017](0017-proof-purge-does-not-follow-devmode.md) | Proof's purge does not follow DEVMODE | accepted | 2026-12-18 |
| [0018](0018-the-public-curator-sample-omits-real-people.md) | The public curator sample omits photographs and biometric reads of real people | accepted | 2026-12-18 |
| [0019](0019-the-drift-job-leaves-recorded-pins-to-the-re-recording.md) | The wire-drift job leaves a recorded package's pin to its re-recording | accepted | 2026-12-27 |
| [0020](0020-keep-darkroom-stage-and-follow-safelight.md) | Keep `/darkroom` in Studio as stage 7 and follow Safelight deliberately | proposed | 2026-12-28 |
| [0021](0021-curator-thumbnails-come-through-the-studio-server.md) | Curator's thumbnails come through the studio's server, which adds the token | proposed | 2027-01-02 |

`0000-template.md` is the template, not a decision.
