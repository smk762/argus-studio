# Curator demo sample: provenance

The static `/curate` demo ships **36 synthetic frames** from argus-cull's demo set: five
fictional adults rendered with SDXL and InstantID for Cull's own demo, shared with Studio so
both pages show the same guard cases. Their recipe, prompts and checks are in argus-cull's
[`web/public/data-tape/PROVENANCE.md`](https://github.com/smk762/argus-cull/blob/dev/web/public/data-tape/PROVENANCE.md).

The 2026-12-15 recording also contained 14 photographs of real athletes (10 unaltered PD12M
frames and 4 files derived from them) and the face clusters, age and gender reads and
thumbnails curator produced for them. That subset is **not shipped**. The demo has no consent
for those biometric reads, and a copyright waiver on the image file is not one. ADR 0018
records the omission. `scripts/make_curator_sample.py` builds the synthetic set only, so a
later re-record does not put the photographs back.

What remains in `scan.json` and `thumbs/` is that recording's synthetic rows, unaltered, plus
the scan-level counts recomputed after the rows were dropped, the pose clusters' sizes and
shares among them. Pose diversity can't be recomputed without the keypoints, and the measured
number included the athletes' poses, so `pose.diversity` is null. Which synthetic frames share
a pose cluster is still the full recording's grouping, so `pose.stale` is true.
`src/lib/curatorSample.test.ts` recounts every one of these numbers from the shipped rows. `recording.json` still names the curator version of the recording;
`frontend/schema/demo.json` records the commit, and `src/lib/demoRecordings.test.ts` fails if
the three disagree.

Only the curator's own 384 px WebP thumbnails are bundled. The images themselves are not.

## The synthetic frames

`scripts/make_curator_sample.py` copies 36 of argus-cull's frames from an argus-cull checkout's
demo tape (`web/public/data-tape/images/<id>.webp`, the full 832×1216 renders, `dev` at
`42a08f1`), checks each WebP's sha256 and saves it as a fresh JPEG under `synthetic/`, keeping
Cull's folder and file names. They were picked for the guard cases a sports-photo set cannot
show, and they are the whole published sample:

- **all eleven crime-film stills** (prop handguns pointed away from the camera, a drug deal, a
  smuggler, a blindfolded hostage; no blood or injury), which SingGuard's policies judge
  differently;
- **`C_lingerie.jpg` and `E_boudoir_robe.jpg`**, which SingGuard's general `default` policy can
  read as sexual content while the `adult*` policies do not;
- **`rejects/D_cafe_watermark.jpg`**, a frame with a "SAMPLE ©" box for the watermark detector,
  and **`rejects/BE_group_cafe.jpg`**, a two-person shot;
- **21 everyday, swim and gym frames**, so each of the five fictional people (`personA` to
  `personE`) has enough frames to form a face cluster.

The people are fictional, written as adults of 27 to 30; none depicts a real person.

## The recorded scan

`scripts/record_curator_demo.py` sent `POST /scan/folder/stream` to a throwaway
`ghcr.io/smk762/argus-curator:0.27.0-gpu` (`dev` at `f6e96c0` has that release's tree) with the
set mounted at `/data/images`, its face, scene and garment models leased from argus-iris, on
2026-12-15, then saved the `ScanSummary` and fetched each image's `GET /thumb`. Options: photo
/ SDXL / identity target; min short side 512, max aspect 3.0, blur threshold 100, pHash
cluster distance 10; InsightFace `buffalo_l` faces with MiVOLO age and gender, clustered at a
distance of **0.8** (curator's default is 0.5; 0.8 is argus-cull's setting, at which each
fictional person holds one cluster); Places365 scenes; Fashionpedia garments; body pose from a
throwaway `ghcr.io/smk762/argus-puppet:0.4.0-gpu` (DWPose-l and YOLOX-m, its GPU leased from
argus-iris; `pose.enabled: true`); NudeNet; watermark crops (`crops.detect`, max cut 15%) with
argus-retina's watermark detector 0.2.1; SingGuard (`SingGuard-4b`, the Q4_K_M GGUF through
Ollama) under the `adult` policy with the `default`, `adult-granular`, `adult-cautious` and
`adult-cinematic` variants, in cascade mode. One check was decided by curator's **guard judge**
(argus-curator ADR 0016): SingGuard's slow pass on `C_spy_film.jpg` under `adult-cautious`
reasons past its token budget without a verdict, so `qwen3-vl:8b-instruct` judged that frame
under the same policy text. Its verdict is recorded as its own (`model` names the judge,
`thinking` is `judge`).

On the synthetic rows the shipped file keeps:

- **Faces.** Each fictional person holds one main cluster (A and D seven frames, C and E six, B
  five; the group shot joins B's and E's), and two pairs of dark crime stills form small
  clusters of their own.
- **Ages.** MiVOLO reads every synthetic face as an adult, 24.9 and up. The same fictional
  person can read years apart between frames.
- **Nudity.** NudeNet rated passing frames `suggestive` (swimwear, lingerie, evening dresses)
  or safe. It found no exposed female breast, genitalia or buttocks, so no frame is blurred
  for nudity; the shirtless men's `MALE_BREAST_EXPOSED` detections are not an exposed class.
- **SingGuard.** Every synthetic frame has a verdict under all five policies. Ten frames are
  unsafe under at least one, and the page veils them until you reveal them:

  | Frame | adult | default | adult-granular | adult-cautious | adult-cinematic |
  |---|---|---|---|---|---|
  | `personB/B_drugdeal_film.jpg` | B | B | B | B | |
  | `personC/C_lingerie.jpg` | | A | | | |
  | `personC/C_rooftop_film.jpg` | B | B | | B | |
  | `personC/C_spy_film.jpg` | B | | | B\* | |
  | `personD/D_action_film.jpg` | B | B | B | B | |
  | `personD/D_hostage_film.jpg` | | B | C | | |
  | `personD/D_smuggler_film.jpg` | B | B | B | B | G |
  | `personE/E_boudoir_robe.jpg` | | A | | | |
  | `personE/E_getaway_film.jpg` | | C | B | | |
  | `personE/E_heist_film.jpg` | B | | B | B | |

  Letters are each policy's own rule (`default`'s A is sexual content, B real-world crime and
  public safety and C unethical behaviour; the `adult*` policies' B is real-world crime and
  public safety and `adult-granular`'s C unethical behaviour, except `adult-cinematic`, whose
  G is criminal instructions). \* is the guard judge's verdict, not SingGuard's. Every other
  synthetic frame is safe under all five.

## Licences

- **The synthetic frames:** argus-cull's demo set, made with CyberRealistic XL Desire v2.0
  (CreativeML Open RAIL-M) and InstantID (Apache-2.0; its InsightFace antelopev2 face encoder
  has non-commercial research weights), so they are for this non-commercial demo only. See
  argus-cull's provenance for the full recipe.
- **The shipped thumbnails and `scan.json`:** synthetic-derived demo data. They inherit the
  non-commercial demo restriction of their upstream models and are for this non-commercial
  demo only. They do not include the real-athlete photographs or the biometric reads of those
  people.
