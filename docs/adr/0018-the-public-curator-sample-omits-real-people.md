---
status: proposed
date: 2026-12-18
deciders: [smk762]
supersedes: [6]
superseded-by: []
tags: [demo, privacy, recordings]
---

# 0018. The public curator sample omits photographs and biometric reads of real people

## Context and problem

[ADR 0006](0006-a-static-demo-export-replays-recordings.md) publishes the demo as a static export of recordings, and says recorded output is re-recorded with the scripts, never hand-edited. The curator sample's 2026-12-15 recording includes 14 photographs of identifiable athletes and the face clusters, age and gender reads and thumbnails curator derived from them. The provenance file said there was no consent. The files were still in `frontend/public/`, so the site served them. A disclaimer is not a reason to keep publishing that data.

Re-recording the synthetic rows alone needs a GPU and a running curator. Leaving the athlete rows in the bundle until that day keeps publishing them.

## Decision drivers

- Audit pack `pack-argus-studio-1c5b35104d`: the real-athlete subset's face clusters, age and gender reads and identifying thumbnails are not to ship without consent.
- ADR 0006's "never hand-edited" rule, which would otherwise keep the rows until a re-record.
- The synthetic frames are fictional and are the guard cases the page exists to show.

## Considered options

1. **Drop the real-person rows from the shipped recording, and stop the builder from fetching those photographs.** Chosen.
2. **Leave the files and rely on the provenance disclaimer.** Rejected: the data was still public.
3. **Wait for a GPU re-record of the synthetic set.** Rejected for the published bundle: the rows would stay up until a machine is free. A later re-record can replace this file; it must not add the photographs back.

## Decision

This record supersedes ADR 0006 and restates what stays in force:

- The public demo is a static export that replays recordings. `npm run build:static` is a separate build. Pages render from bundled recordings, with `<RecordedDemoNote>`, never a spinner or "unreachable".
- Recordings follow `dev` HEAD. `frontend/schema/demo.json` and `demoRecordings.test.ts` keep a recording, its record and the wire pin in agreement. That covers the `/` caption (lens) and `/curate` (curator). Three bundled samples are exempt, and the test lists them, so a new sample must be recorded in `demo.json` or named here:
  - `/atlas` replays real argus-atlas jobs that name their own atlas version. They are re-recorded when a release changes what the page shows, not on every `dev` commit.
  - `/proof` is hand-made: no real evaluation has been recorded yet. It is allowed only while the page labels it "Synthetic sample, hand-made scores", and a recorded run (#280) replaces it.
  - `/darkroom` shows argus-safelight's fixture records, copied unchanged and re-copied from there, never edited here.
- Recorded output is re-recorded with the scripts, never hand-edited. The curator sample holds no photograph of a real person, and no face cluster, age and gender read or thumbnail derived from one. Its scan is a whole recording of the synthetic frames (2026-12-27), so every scan-level number describes the shipped rows.
- `demo.json`, `recording.json` and `pins.json` name the curator build that made the recording. `demoRecordings.test.ts` must pass on the shipped bundle, and `curatorSample.test.ts` recounts the scan-level numbers from the shipped rows.
- The photographs' thumbnails are deleted from `frontend/public/curator-sample/`, not only unlisted: the export copies `public/` whole, so a file left there is published. `curatorSample.test.ts` fails on any bundled thumbnail that isn't a synthetic row's.
- A deploy is checked after the fact. `/curator-sample/thumbs/handball_a/01.webp` and `/curator-sample/thumbs/skier/02.webp` must return 404 on staging after the merge, and on production after the next `v*` tag. Until that tag, production serves v0.7.1, which still has them.
- Git history is not rewritten here. Earlier commits and the tags up to v0.7.1 still hold the thumbnails and the reads; removing them needs a force-push that the branch rulesets refuse, so it is the deciders' separate call.
- `scripts/make_curator_sample.py` builds the synthetic set only. It does not fetch the photographs.
- The export's CSP, the deploy workflow and Bombadil-on-the-export are unchanged from ADR 0006.

## Consequences

- Good: from its next release, the public demo no longer serves those photographs or their biometric reads.
- Bad: `/atlas`, `/proof` and `/darkroom` can fall behind their packages without a "Demo recordings behind dev" issue.
- Bad: the public repository's history still holds the removed files.

## When to revisit

When a proof run is recorded (#280), move `/proof` into `demo.json`.

## Sources

- Audit pack `pack-argus-studio-1c5b35104d`.
- ADR 0006 (static export, recordings not hand-edited).
- `frontend/public/curator-sample/PROVENANCE.md`.
