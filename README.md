<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/smk762/argus-cortex/dev/brand/packages/studio/argus-studio-lockup-dark.svg">
    <img alt="Argus Studio" src="https://raw.githubusercontent.com/smk762/argus-cortex/dev/brand/packages/studio/argus-studio-lockup-light.svg" height="52">
  </picture>
</h1>

The Argus suite's web UI and compose orchestration. The main page demonstrates [argus-lens](https://github.com/smk762/argus-lens) structured image captioning — paste a URL, drag in images, pick a server-side folder, or caption straight from an [Immich](https://immich.app) album — and inspects training-optimised caption variants, raw model outputs, and auto-removed tag analysis. A **curator** view at [`/curate`](http://localhost:3000/curate) talks to [argus-curator](https://github.com/smk762/argus-curator) for dataset ingestion, folder scans, and exports. Upstream acquisition ([argus-quarry](https://github.com/smk762/argus-quarry)) runs as a compose profile.

> Formerly `argus-vision-demo` — the old GitHub URL redirects here.

Designed as a living onboarding document -- every parameter includes an inline explanation of what it does and why.

![Input form with pipeline parameters](docs/images/spa-form.png)

![Caption variants output](docs/images/spa-output-variants.png)

![Raw model outputs and auto-removed tags](docs/images/spa-output-raw.png)

<sub>Screenshots are from the static demo, captioning [Painted Lady by the U.S. Fish and Wildlife Service, Northeast Region](https://www.flickr.com/photos/usfwsnortheast/48671279001), [Public Domain Mark 1.0](https://creativecommons.org/publicdomain/mark/1.0/), shared from argus-lightbox's demo set.</sub>

## Quick Start

What each UI needs live, and how to run it with no GPU:
[What to run for which UI](https://docs.dragonhound.dev/setup/which-services/#studio).
The external services (ComfyUI, Ollama, NudeNet, SingGuard, the GPU host and the
rest) each have a setup page under
[Setup and services](https://docs.dragonhound.dev/setup/), in the suite
handbook ([argus-handbook](https://github.com/smk762/argus-handbook)).

### Whole suite in one stack (recommended)

The suite repos are designed to run together but stay loosely coupled — bring up
only what you need with compose **profiles**. By default the backends run from
their **published GHCR images**, so no sibling checkouts are needed:

```bash
git clone https://github.com/smk762/argus-studio   # this repo
cd argus-studio
cp .env.example .env      # set DATASET_DIR / OUTPUT_DIR, choose UI mode, etc.
```

Then, from this repo root (`frontend` builds locally; the backends pull GHCR images):

```bash
docker compose up                    # frontend only (demo mode, no backend)
docker compose --profile curator up  # frontend + argus-curator
docker compose --profile lens    up  # frontend + argus-lens
docker compose --profile gallery up  # argus-quarry: acquire PD/CC0 images -> DATASET_DIR
ARGUS_CURATOR_UI_MODE=live \
docker compose --profile forge   up  # frontend + curator + argus-forge (training configs)
docker compose --profile proof   up  # frontend + argus-proof (post-training LoRA evaluation)
docker compose --profile atlas   up  # frontend + argus-atlas (fantasy-map bakes from real terrain)
docker compose --profile darkroom up # frontend + argus-darkroom (needs ARGUS_SINGGUARD_URL; not in full)
docker compose --profile mask    up  # frontend + argus-mask (talking-face viewer on :8109; not in full)
docker compose --profile full    up  # whole suite (pull + run GHCR images)
docker compose --profile full    pull  # refresh the images to the current *_TAG
```

Every backend defaults to the release this studio was checked against.
Override one with its `*_TAG` var in `.env` (see `.env.example`):

| Service | Var | Default |
|---|---|---|
| argus-curator | `CURATOR_TAG` | `0.29.1` (`0.29.1-gpu` under `compose.gpu.yaml`) |
| argus-lens | `LENS_TAG` | `0.20.1` |
| argus-quarry | `QUARRY_TAG` | `0.7.1` |
| argus-forge | `FORGE_TAG` | `0.6.0` (`0.6.0-train` under `compose.train.yaml`) |
| argus-proof | `PROOF_TAG` | `0.11.0` |
| argus-atlas | `ATLAS_TAG` | `0.7.1` |
| argus-darkroom | `DARKROOM_TAG` | `0.6.0` |
| argus-survey | `SURVEY_TAG` | `0.5.0` |
| argus-sightline | `SIGHTLINE_TAG` | `0.3.0` |
| argus-mask | `MASK_TAG` | `0.8.0` |
| argus-puppet | `PUPPET_TAG` | `0.6.0` |
| Ollama | `OLLAMA_TAG` | `0.40.16` |

**Build from local source instead** — clone the sibling repos and layer the build
override, which re-adds each backend's `build:` context:

```bash
git clone https://github.com/smk762/argus-lens    ../argus-lens
git clone https://github.com/smk762/argus-curator ../argus-curator
git clone https://github.com/smk762/argus-quarry  ../argus-quarry   # gallery profile
git clone https://github.com/smk762/argus-forge   ../argus-forge    # forge profile
git clone https://github.com/smk762/argus-proof   ../argus-proof    # proof profile
git clone https://github.com/smk762/argus-atlas   ../argus-atlas    # atlas profile

docker compose -f compose.yaml -f compose.build.yaml --profile full up --build
```

| Profile | Services started | Use it for |
|---|---|---|
| _(none)_ | frontend | Public captioning + read-only `/curate` demo |
| `curator` | frontend + argus-curator + nudenet | Scanning / exporting datasets |
| `lens` | frontend + argus-lens + ollama (+ the one-shot `ollama-pull`) | Captioning against a running engine. The bundled Ollama serves lens's caption refinement |
| `gallery` | argus-quarry (acquisition job) + argus-quarry-server | Acquiring PD/CC0 images with provenance into `DATASET_DIR`, browsable at `/gallery` |
| `forge` | frontend + argus-curator + argus-forge | Turning `/curate` exports into ready-to-run LoRA training configs (kohya / OneTrainer / diffusers) at `/forge`. Set `ARGUS_CURATOR_UI_MODE=live` for the export flow that hands off to it; `/forge` also takes an export dir typed by hand |
| `proof` | frontend + argus-proof | Post-training LoRA evaluation ([epic](https://github.com/smk762/argus-studio/issues/6)): review scored eval runs at `/proof` — pass/fail verdict, per-metric scores, and a keyboard-first HITL review (5-star + structured reject reasons, blind mode) against argus-proof on :8104 |
| `atlas` | frontend + argus-atlas | Baking a georeferenced fantasy-map overlay from a DEM at `/atlas`: GDAL controls, a ComfyUI restyle (off unless `ARGUS_ATLAS_ALLOW_BAKE=1`), the alignment gate, and a PMTiles archive, against argus-atlas on :8105 |
| `darkroom` | frontend + argus-darkroom | Guarded generation at `/darkroom`. Needs `ARGUS_SINGGUARD_URL` and ComfyUI; not part of `full`, because no SingGuard is bundled and darkroom refuses to start without one |
| `mask` | frontend + argus-mask | A talking face: audio in, a rigged head speaking in step on any screen. Mask serves its own viewer on :8109 (loopback, `MASK_PUBLISH`); studio only links to it from the footer when `ARGUS_MASK_UI_URL` is set. Faces go in `MASK_ASSETS_DIR`. Not part of `full` |
| `puppet` | argus-puppet | Body pose for curator's pose stage (curator 0.20+, `ARGUS_CURATOR_PUPPET_URL=http://argus-puppet:8220`), which `/curate`'s Selection coverage shows. A service on :8220 (loopback, `PUPPET_PUBLISH`), not a page; fetch its weights once with `docker compose --profile puppet run --rm argus-puppet argus-puppet models fetch`. Not part of `full` |
| `full` | frontend + curator + nudenet + lens + ollama + quarry server + forge + proof + atlas | End-to-end acquire → curate → caption → forge → evaluate → bake (set `ARGUS_CURATOR_UI_MODE=live`) |

**argus-quarry** (the `gallery` profile) is the upstream producer: it fetches
public-domain / CC0 images from open archives with full provenance and licence
records, grouped into LoRA-training categories (`identity` / `wardrobe` /
`setting` / `concept`), and publishes a curator-ready `<category>/<subject>/`
tree into `DATASET_DIR`. Run it first, then curate the published images:

```bash
docker compose --profile gallery up   # fetch -> pool -> publish DATASET_DIR
docker compose --profile curator up   # then scan/curate on /curate
```

**NVIDIA GPUs** (optional, needs the NVIDIA Container Toolkit): layer the override so
the base stack still runs on CPU-only machines.

```bash
docker compose -f compose.yaml -f compose.gpu.yaml --profile full up
```

Before the first GPU `up`, create the lock directory or Docker bind-creates
`/run/argus-gpu` as root-owned and the non-root lens container cannot take a lease:

```bash
echo 'd /run/argus-gpu 2770 root argus -' | sudo tee /etc/tmpfiles.d/argus-gpu.conf
sudo systemd-tmpfiles --create /etc/tmpfiles.d/argus-gpu.conf
```

**Live training from `/forge`** (optional, a trusted GPU host only): layer
`compose.train.yaml`. It runs argus-forge's `-train` image (torch + kohya
sd-scripts) on the GPU and switches its demo-safe default off. `/forge` then
trains the config **Generate + write** put into the export, streams the run's
log, and can cancel it. It starts one run at a time. Never layer this on a
public demo.

```bash
ARGUS_CURATOR_UI_MODE=live docker compose -f compose.yaml -f compose.train.yaml --profile forge up
```

The only cross-service coupling is the **curate → caption handoff**: curator and lens
share the dataset at `/data/images` (`DATASET_DIR`) so lens can read the manifest's
`abs_path` entries and write `.txt` sidecars. The curator calls lens
server-to-server at the compose service DNS name (`http://argus-lens:8100`), not
`localhost`. Each service still runs perfectly on its own.

**Suite directory labels.** Every Argus service container in `compose.yaml` carries the labels argus-iris's node agents read to list the suite's services (`argus.peer`, `argus.service`, `argus.health`, `argus.port`), and `ARGUS_PEER` in its environment: lens, curator, quarry (the server), forge, proof, atlas, darkroom, survey, mask and puppet. The frontend, argus-sightline, the upstream NudeNet image, Ollama and the run-to-completion jobs are not labelled. A label on an image released before argus-cortex 0.16 is harmless: the directory lists the service and marks its health "off contract" until the image is one built with the shared `/health`.

### Run services individually

You can also run any piece outside Docker. Start the `argus-lens` server (in a separate terminal):

```bash
# In the argus-lens repo (PyPI install)
pip install argus-lens[server,local]
argus-lens serve --cors --port 8100
```

If you are developing **argus-lens locally**, rebuild the wheel and reinstall into the same environment you use for `serve` (the demo always talks to whatever is running on `ARGUS_LENS_BROWSER_URL`). Targets use [uv](https://docs.astral.sh/uv/) so installs work on PEP 668 (externally managed) system Pythons:

```bash
cd ../argus-lens
uv venv                 # once: create .venv in the repo
source .venv/bin/activate
uv build
uv pip install --force-reinstall "$(ls -t dist/*.whl | head -1)[server,local,cli]"
argus-lens serve --cors --port 8100
```

Or use an editable install while hacking Python: `uv pip install -e ".[server,local]"` from the argus-lens repo (no wheel step).

### Caption page (`/`)

The caption page has five input modes (drag-and-drop works anywhere on the page —
images land in **Upload**, a `.jsonl` lands in **Curate manifest**):

- **Single URL** — paste an image URL for one structured caption (`POST /caption/url`).
- **Upload** — drag-and-drop (or browse) images from your machine; they stream through `POST /caption/stream` with per-image progress. A single image gets the full variant breakdown; multiple images run as a batch.
- **Local folder** — batch-caption every image in a server-side folder (`POST /caption/folder`), writing a `.txt` sidecar next to each image. The folder picker browses `GET /folders`, which requires a source root:

  ```bash
  argus-lens serve --cors --port 8100 --source-root /path/to/images
  # or: ARGUS_LENS_SOURCE_PATH=/path/to/images argus-lens serve --cors
  ```

  In the suite compose this is preset to `/data` (`ARGUS_LENS_SOURCE_PATH`). That fence covers the dataset at `/data/images`, curator's exports at `/data/out` and the quarry pool at `/data/quarry`, so folder captioning and `GET /folders` can see all three. Set `ARGUS_LENS_SOURCE_PATH=/data/images` to keep captioning off the exports and the pool. You can also type a path manually if browsing is disabled.
- **Immich** — batch-caption an album on your [Immich](https://immich.app) photo server (`POST /immich/caption/stream`), optionally writing each caption back to the asset's description in Immich. Requires `IMMICH_URL` / `IMMICH_API_KEY` on the argus-lens server.
- **Curate manifest** — upload a `manifest.jsonl` produced by `/curate` (`POST /caption/manifest`); each row's `target_profile` is applied per image. Images must be reachable at their `abs_path` (the shared `/data/images` mount).

**Immich, end to end.** Pick an album and press **Caption album**; with **Write captions back to Immich** on, each caption becomes the asset's description and its tags become Immich tags (`PUT /api/assets/{id}`, `PUT /api/tags`, `PUT /api/tags/assets`). Lens 0.19 tags each description it writes `argus-lens`, and **Write to** says which assets a run may change: *empty descriptions and ones lens wrote* (lens's default), *only assets with no description* (for a repeat run that should touch only new uploads), or *every asset, a person's description too*, which asks before it runs. An asset a mode leaves alone is listed as skipped, with lens's reason. Descriptions from lens 0.18 or earlier carry no tag, so only the last mode replaces them. The tab's category defaults to *Description: sentences (lens's default)*, which sends none, so lens 0.19.1 writes a sentence or two a person reads (lens ADR 0024); pick a category such as Identity to write that caption instead. The API key needs `album.read`, `asset.read` (lens 0.19 reads each asset's description and tags before writing, and finds an album's assets by search), `asset.download`, `asset.update`, `tag.create` and `tag.asset`. Here an album of fourteen public-domain and CC0 photos (twelve from argus-lightbox's demo set, two from the `/curate` sample) was captioned by the argus-lens 0.15.0 release on its default `hybrid:ram+florence2` backend:

![The Immich tab: the album, the write-back toggle and fourteen captioned results](docs/images/immich-studio-caption.png)

The same album in Immich afterwards, and an asset's info panel with the caption as its description:

![The album in Immich: a volleyball serve, a tree at sunset, a roe deer, a robin, a red squirrel, a painted lady butterfly, fireworks, an aurora, lava at Kīlauea, a handball player, fruit and the Mezquita of Córdoba](docs/images/immich-album.jpg)

![An Immich asset, an elephant silhouetted against the sunset, whose description is the argus-lens caption](docs/images/immich-asset-info.jpg)

**What a result contains** (argus-lens ≥ 0.6): one caption per category (`identity`, `wardrobe`, `pose_composition`, `setting`, `lighting`, `action`), each leading with its own category, plus `training` (tag-style, for SDXL/CLIP), **`training_prose`** (sentence-style, for Flux/SD3/T5) and `zeroshot`. Every variant passes a coherence post-check, so dangling fragments, "The image shows…" openers and hedging are repaired before display. `metadata.subjects` carries a headcount (`count`, `multiple`, `agree`), so multi-person images can go to face identification in argus-curator. `metadata.buckets` carries the per-category tags behind each caption. `metadata.refine` records which variants an LLM rewrote and why any rewrite was rejected.

**LLM refinement is on by default** (lens ≥ 0.10). Lens rewrites its training captions with a chat model and keeps a rewrite only if it passes the post-check. In the suite compose, the `lens` and `full` profiles start a bundled `ollama` service and pull `qwen3:8b` into it, so this works with no setup. It needs about 6 GB of VRAM while loaded. Set `ARGUS_LENS_REFINE=off` to switch it off, or point `ARGUS_LENS_REFINE_BASE_URL` / `ARGUS_LENS_REFINE_MODEL` at another OpenAI-compatible LLM. If the endpoint is unreachable, lens writes its deterministic captions.

The caption page shows `training_prose` directly under `training`, and the headcount above the variants: a multi-person image, or one where the tags and prose disagree on the count, is flagged for face ID in `/curate`. Against an older lens server neither appears.

**WD14 tags + an Ollama VLM for prose.** In the suite compose, set `ARGUS_LENS_BACKEND=hybrid:wd14+openai-compat` with `ARGUS_LENS_OPENAI_COMPAT_BASE_URL` / `ARGUS_LENS_OPENAI_COMPAT_MODEL` (e.g. `http://<ollama-host>:11434/v1`, `qwen3-vl:8b`). The URL is reached from inside the lens container, so use the LAN host's IP, or `host.docker.internal` for an Ollama on the compose host. The other lens settings are in [Configuration](#configuration).

### Curator SPA (`/curate`)

The curator UI calls `ARGUS_CURATOR_BROWSER_URL` (default `http://localhost:8101`). Run the FastAPI app from [argus-curator](https://github.com/smk762/argus-curator) in another terminal.

In live mode the page also offers:

- **Add images to dataset** — drag-and-drop images into a folder under the shared dataset (`POST /upload` on the curator), or pull an Immich album into it via argus-lens (`POST /immich/pull`); the target folder is pre-filled for scanning.
- **Cached scans** — the scans the curator keeps (`GET /scans`). Open one without rescanning, or press **Again** to refill the form from it. **Delete** removes a cached scan when the curator advertises `scan_delete`. **Stop** (a running scan) and **Purge** (every cached scan) appear when it advertises `scan_control`. Against a curator without `/scans`, the page falls back to a history kept in the browser.
- **Detector badges** — what the curator reports from `GET /detectors`, from torch, cuda and CLIP through faces, FairFace, MiVOLO, NudeNet, EraX, SingGuard, watermark crops, scenes and garments. Greyed-out options explain themselves.
- **Export modes** — copy, symlink or move. **Move** relocates the source images, so the curator rejects it unless it was started with `--allow-move` (`ARGUS_CURATOR_ALLOW_MOVE=1`), and the option is disabled to match.
- **Deleting source images** — **Delete selected** and **Delete rejected** remove files from disk after a confirm. They need `ARGUS_CURATOR_ALLOW_DELETE=1` (or `DEVMODE=1`) on the curator. Without it, only **Delete under-18 exposed** works, for frames the curator reads as under 18 with exposure: safety cleanup of minor-exposed frames is intentionally available on disk without enabling general arbitrary deletion (enforced server-side in argus-curator, and gated behind `ARGUS_CURATOR_API_TOKEN` on curator 0.26+). Compose leaves both flags commented out.
- **Forge training config** — after export (and captioning), [argus-forge](https://github.com/smk762/argus-forge) turns the export into a ready-to-run LoRA config for kohya sd-scripts, OneTrainer, or diffusers (`POST /config` on `ARGUS_FORGE_BROWSER_URL`, default `http://localhost:8103`), seeded from the same selection-insight heuristics the panel displays. Demo mode offers a client-side kohya TOML download instead. Two caveats when forge runs in Docker: the generated configs reference **container paths** (`/data/out/…`), so substitute your `OUTPUT_DIR` (and prefer `copy`-mode exports over `symlink`) when running `train.sh` on the host; and if you run forge outside compose, start it with `argus-forge serve --cors` so the browser can reach it.

### Gallery (`/gallery`)

A view over [argus-quarry](https://github.com/smk762/argus-quarry)'s provenance database (`ARGUS_QUARRY_BROWSER_URL`, default `http://localhost:8102`): pool stats, licence/source/category/subject filters, thumbnails, and a per-image provenance card (source page, photographer, attribution, SHA256). Every photo links straight into `/curate` with its published subject folder preselected. Run the server with the `gallery` profile, or standalone:

```bash
pip install "argus-quarry[server]"
argus-quarry serve --cors --port 8102
```

**Sources** (the second tab on `/gallery`, or `/gallery?view=sources`) browses two large public-domain datasets without downloading them. **PD12M** has 12.4M CC0 / Public Domain Mark images from 640 institutions. **Megalith-10m** has 9.58M Flickr photos marked public domain, CC0, Flickr Commons or US Gov. Quarry searches a local index of each dataset's metadata (links, captions, sizes), and thumbnails come straight from where each archive hosts its images. Narrow the matches by caption words, institution or Flickr account, licence, minimum size and orientation, and optionally tick individual images. Then name a category and subject folder and land that slice in the pool through quarry's normal ingest (licence gate, SHA256 dedup, provenance).

- With `ARGUS_QUARRY_ALLOW_FETCH=1` on the quarry server, **Fetch into the pool** does it in place and streams progress. It is a cross-origin POST, so also set `ARGUS_QUARRY_CORS_ORIGINS` to the studio origin(s) (argus-quarry ≥ 0.3.1).
- Otherwise (the default), **Download slice.json** saves the slice. Land it on the quarry host with `argus-quarry archives fetch slice.json`.

Setup, once (this needs argus-quarry with the `archives` extra, which the image includes):

```bash
# in the argus-quarry repo: archive the metadata (~45 GB incl. PD12M's CLIP embeddings; no photos)
HF_TOKEN=hf_... uv run scripts/fetch_public_domain_metadata.py --root /media/photos/public_domain
# in .env here: PUBLIC_DOMAIN_DIR=/media/photos/public_domain (optionally ARGUS_QUARRY_ALLOW_FETCH=1), then
docker compose run --rm argus-quarry-server archives index    # builds the search index under QUARRY_HOME
```

PyPI install:

```bash
pip install "argus-curator[server,gpu]"
argus-curator serve --cors --port 8101
```

**Local wheel** (after `uv build` or `hatch build` in the argus-curator repo — you should see something like `dist/argus_curator-0.1.1.dev2+g…-py3-none-any.whl`):

```bash
cd ../argus-curator
source .venv/bin/activate    # or: uv venv && source .venv/bin/activate
uv build
WHEEL="$(ls -t dist/*.whl | head -1)"
uv pip install --force-reinstall "${WHEEL}[server,gpu]"
argus-curator serve --cors --port 8101
```

Use `"${WHEEL}[server]"` instead of `[server,gpu]` if you only need the HTTP API without optional GPU detectors and embeddings. Editable alternative: `uv pip install -e ".[server,gpu]"` from the argus-curator repo.

From **this** repo root (activate the same Python venv you use for `argus-curator serve`), reinstall the newest wheel without `cd` by pointing at the sibling `dist/` (build in argus-curator first so `dist/*.whl` exists):

```bash
WHEEL="$(ls -t ../argus-curator/dist/*.whl | head -1)"
uv pip install --force-reinstall "${WHEEL}[server,gpu]"
```

Then launch the demo frontend:

```bash
# Docker (recommended)
cp .env.example .env
docker compose up          # add --build to rebuild the frontend after source changes
```

```bash
# Or local dev
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) (captioning) or [http://localhost:3000/curate](http://localhost:3000/curate) (curation).

### Proof (`/proof`)

Review post-training LoRA evaluation runs from [argus-proof](https://github.com/smk762/argus-proof) (`ARGUS_PROOF_BROWSER_URL`, default `http://localhost:8104`). A run browser lists scored runs; the selected run shows its pass/fail **verdict**, group-collapsed pass-rate, per-metric means (identity / adherence / quality / preference / safety), diversity, and scorer provenance. Below it is the **human-in-the-loop review**: a keyboard-first grid (`1`–`5` rate, `0` clear, arrows move) with a 5-star rating and a structured, multi-label reject taxonomy (deformation / decoherence / ID-not-applied / …) captured as structured codes, not free text. **Blind mode** hides each sample's checkpoint/weight/epoch/seed and randomises order to remove expectation bias, revealing provenance after you rate; the borderline (needs-review) band is surfaced first via the automated pre-pass. Saving folds the ratings + reasons + rater id back into the report and recomputes the verdict (`POST /report/{id}/hitl`). Proof's writes need `ARGUS_PROOF_API_TOKEN` and are refused from another site. `PROOF_DEVMODE=1` adds the purge; keep it at `0` (as in `.env.example`) otherwise, and never use a `PROOF_TAG` below 0.9.0 with it, since those accept a write from any site (ADR 0015). Demo mode reviews a bundled sample report with no backend; run the server with the `proof` profile, or standalone:

```bash
pip install "argus-proof[server]"
argus-proof serve --cors --port 8104
```

### Atlas (`/atlas`)

Bake one georeferenced fantasy-map overlay from real terrain with [argus-atlas](https://github.com/smk762/argus-atlas) ([PyPI](https://pypi.org/project/argus-atlas/); `ARGUS_ATLAS_BROWSER_URL`, default `http://localhost:8105`). It is the stage after proof: a cartography LoRA that passed evaluation goes in as a file, and atlas does the geodata work with GDAL.

- **Host doctor** (`GET /doctor`) reports GDAL, the tiler, the PMTiles packer, the bake backend and the server's directories. It is collapsed, and probes only when opened.
- **New canvas** picks a DEM (GeoTIFF or `.vrt` mosaic) and an optional OSM extract from what the server lists under `ARGUS_ATLAS_DEM_DIR` (`GET /inputs`), takes an AOI in degrees and an optional gdalwarp `resampling` method, and builds the hillshade, slope, layer masks and composite (`POST /controls`). No GPU, so this works on a read-only host too. A job pins the hash of a `.vrt` file, not of the tiles it lists, so a changed tile under an unchanged `.vrt` goes unnoticed.
- **Fetch OSM** (`POST /osm`) asks the server to fetch layers for the AOI from Overpass into `ARGUS_ATLAS_DEM_DIR/osm/<name>/`, then selects the new extract. It is off unless the server sets `ARGUS_ATLAS_ALLOW_OSM=1`; the form then stays visible with the reason.
- The **job view** shows each control on the canvas grid with the painted map over it and an opacity slider. The coastline should not move as you fade: the model only painted pixels inside a frame GDAL had already georeferenced. Jobs labelled with `argus-atlas labels --job` get a toggle that draws the place names over the canvas (`GET /jobs/{id}/labels`); names never enter the raster, and no route builds them. Stage timings sit below the bake form.
- **Chunks** baked with `argus-atlas chunk` show their `z/x/y` tile and recipe in the job list. Baking a chunk from this page drops its recipe, and a chunk whose crop failed can't be tiled until it is baked again.
- **Bake** streams `POST /bake/stream` with a style preset (`GET /presets`), a checkpoint and an optional LoRA. It is off unless the server sets `ARGUS_ATLAS_ALLOW_BAKE=1`; the form then stays visible with the reason. A bake that fails the alignment gate keeps its PNG and writes no GeoTIFF.
- **Cut PMTiles** (`POST /tiles`) packs the aligned GeoTIFF up to its native zoom; the archive downloads from the page. Drape it on a basemap with atlas's `examples/viewer.html`. When atlas answers 409, the page shows its reason.
- **Provenance** lists the DEM hash and every GDAL command, so a bake from a single GeoTIFF can be replayed and checked against its input. For a `.vrt` mosaic the hash covers only the index, so a replay is only as faithful as the tiles left beside it.

In compose, put DEMs (GeoTIFF or `.vrt`) in `DEM_DIR` and point `MODELS_DIR` / `ARGUS_COMFYUI_URL` at the ComfyUI the bake uses. To run `chunk --recipe <name>` from the image, put recipes in `ATLAS_RECIPES_DIR`, which mounts read-only at `/data/recipes`. Standalone (GDAL must be installed):

```bash
pip install "argus-atlas[server,cli,tiles]"
argus-atlas serve --cors          # :8105; add ARGUS_ATLAS_ALLOW_BAKE=1 to bake
```

### Darkroom (`/darkroom`)

Guarded image generation with [argus-darkroom](https://github.com/smk762/argus-darkroom) (`ARGUS_DARKROOM_BROWSER_URL`, default `http://localhost:8106`), the stage after proof: a LoRA that passed evaluation can be tried here, and a passed report on `/proof` links to it.

- **Compose** a prompt with a checkpoint, LoRAs, an enforcing SingGuard policy and advisory ones. **Check** (`POST /preflight`) shows the pre-flight verdict before anything is generated.
- **Generate** streams `POST /generate/stream` over SSE, then shows what every guard said about the output and which rule fired.
- **History** lists every attempt's record, with filters. A record that was refused, failed or deleted, or whose image was omitted, never shows an image. **Download archive** (`GET /archive`) saves the records.
- When `/health.read_only` is true, Check, Generate and Remove image are disabled, and the client refuses to send them.
- With no darkroom answering, demo mode shows a bundled read-only sample.

The `darkroom` profile runs it on loopback only (`DARKROOM_PUBLISH`). It is not part of `full`: darkroom won't start without `ARGUS_SINGGUARD_URL`, and no SingGuard is bundled. It also needs ComfyUI and `DARKROOM_MODELS_DIR`.

### Static demo (no backends, any static host)

`docker compose up` with no profile still needs a Node server. For a fully
static, backend-free public demo (e.g. Cloudflare Pages), build a Next static
export instead:

```bash
cd frontend
npm ci
npm run build:static        # = NEXT_PUBLIC_DEMO_STATIC=1 next build -> frontend/out/
npx serve out               # or any static file server, to preview
```

Every page renders from bundled recorded output and says so: `/` replays one
real argus-lens caption run, `/curate` replays a recorded argus-curator 0.27.0
scan of 36 synthetic frames from argus-cull's demo set (photographs of real
people are not in the bundle; see its `PROVENANCE.md`), built by
`scripts/make_curator_sample.py` (`public/curator-sample/`, written by
`scripts/record_curator_demo.py`), `/forge`
builds kohya configs in the browser, `/atlas` browses seven recorded argus-atlas
jobs (one per style) from the Iceland bake at chunk zoom 8 that argus-realms
serves at https://atlas.dragonhound.dev
(`public/demo/atlas/`, written by `scripts/bundle_atlas_demo.py` through
argus-atlas's own job store), `/darkroom` shows its bundled sample, `/proof`
shows a "coming soon" state (no real evaluation recorded yet) with an opt-in,
clearly labelled synthetic preview, and `/gallery` explains what it needs. A
thin banner links back to the repo.

Deploys are automatic: `.github/workflows/deploy-demo.yml` builds every `dev`
commit that passes CI and publishes `frontend/out` to the Cloudflare Pages
project `argus-studio` as production (`--branch main`; any other branch name is
only a preview). It needs the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
secrets in the `cloudflare-pages` environment. By hand, from `dev`'s tip: `npm run build:static`, then
`npx wrangler pages deploy out --project-name argus-studio --branch main`.
The static flag selects a different *build*; it is never set for the published image, which keeps resolving its config per request (#56).

## Architecture

```
argus-quarry (gallery profile, run-to-completion)
   └─ acquire PD/CC0 + provenance ──▶ /data/images (DATASET_DIR)

browser (:3000)  →  Next.js frontend
                         ├─ /caption/*, /immich/*  →  argus-lens (:8100)          →  captioning
                         ├─ /scan, /upload, …      →  argus-curator (:8101)       →  curation API
                         ├─ /photos, /stats, …     →  argus-quarry-server (:8102) →  provenance (read-only)
                         ├─ /config                →  argus-forge (:8103)         →  training configs
                         ├─ /reports, /report/*    →  argus-proof (:8104)         →  LoRA evaluation + HITL review
                         ├─ /controls, /bake/*, …  →  argus-atlas (:8105)         →  DEM → fantasy-map PMTiles
                         └─ /preflight, /generate/* →  argus-darkroom (:8106)     →  guarded generation

curate → caption → forge handoff ("full" profile):
   /curate export ── manifest ──▶  argus-lens /caption/manifest/stream
        └───────────── shared /data/images ─────────────┘
   then argus-forge /config reads the export (+ collects .txt sidecars)
        and writes kohya / OneTrainer / diffusers configs under <export>/forge/

Immich (optional):  argus-lens ⇄ IMMICH_URL  (album captioning, write-back, pull-to-dataset)
```

Reads go from the browser to each backend. A **write** (any method but GET) to
lens, curator, forge or proof goes to the studio's own server instead, at
`/api/svc/<service>/…`, which forwards it to the service's server URL
(`ARGUS_LENS_URL` and so on) with that service's token added, so the token never
reaches the browser ([ADR 0016](docs/adr/0016-writes-to-token-guarded-services-go-through-the-studio-server.md)).
Curator's thumbnails take the same way, because a newer curator asks for its
token on images too ([ADR 0021](docs/adr/0021-curator-thumbnails-come-through-the-studio-server.md)).
Darkroom and atlas writes go straight from the browser to those backends.
Each of these services also refuses a cross-site write itself.

Argus Studio is a thin frontend-only wrapper. It sends JSON requests to the `argus-lens` and `argus-curator` HTTP servers and renders results. No backend code lives in this repo — the suite `compose.yaml` runs the backends from published GHCR images by default (or builds them from their sibling repositories when you layer `compose.build.yaml`).

- **Frontend** — Next.js 16 (App Router) + Tailwind CSS v4, light and dark themes
- **Captioning server** — `argus-lens[server]` (see [argus-lens](https://github.com/smk762/argus-lens))
- **Curation server** — `argus-curator[server]` (optional `gpu` extra; see [argus-curator](https://github.com/smk762/argus-curator))

### Wire types

`frontend/src/lib/generated/` holds TypeScript generated from the cortex, curator, forge and proof wire schemas. The schemas are committed under `frontend/schema/`, and `pins.json` records each one's `dev` commit, the package version at that commit and the file's sha256: Studio follows each package's `dev` HEAD, not a release. `npm run wire:pull` (or `npm run wire:pull -- curator` for one) fetches them at the current `dev` HEAD; then fix whatever `npm run typecheck` reports. A daily workflow (`.github/workflows/wire-drift.yml`) does the same and opens a `chore/wire-sync` PR when a package's `dev` has moved on, or an issue when the checks fail. `npm run wire:check` is the CI step that fails on drift, and needs no network or sibling checkout. One pin is a data file rather than a schema (`"kind": "fixture"`): argus-forge's `forge-parity.json`, forge's own answers for the training heuristics and the kohya config. `src/components/curator/forgeParity.test.ts` checks `types.ts` (`suggestTrainingParams`, `datasetSizeStatus`) and demo mode's `forgeDemo.ts` against it, so when forge changes them the drift job's checks fail until the twins follow.

### Package docs

Each package's own README and `docs/*.md` pages, and the suite's setup guides, are published by [argus-handbook](https://github.com/smk762/argus-handbook) at [docs.dragonhound.dev](https://docs.dragonhound.dev/packages/). Studio's `/docs` keeps only the captioning concepts; its old `/docs/setup/…` and `/docs/packages/…` paths redirect there (301), in both the server build (`next.config.ts`) and the static demo (`frontend/public/_redirects`).

## Configuration

| Variable | Default | Description |
|---|---|---|
| `ARGUS_LENS_BROWSER_URL` | `http://localhost:8100` | URL the **browser** uses to reach the argus-lens API |
| `ARGUS_CURATOR_BROWSER_URL` | `http://localhost:8101` | URL the **browser** uses to reach the argus-curator API (`/curate`) |
| `ARGUS_QUARRY_BROWSER_URL` | `http://localhost:8102` | URL the **browser** uses to reach the argus-quarry provenance API (`/gallery`) |
| `PUBLIC_DOMAIN_DIR` | `./public_domain` | Host dir holding the archived `pd12m/` and `megalith/` metadata, mounted read-only into the quarry server for `/gallery` → Sources |
| `ARGUS_QUARRY_ALLOW_FETCH` | _(unset)_ | Let the quarry server land a Sources slice in the pool itself; unset, the page hands back `slice.json` + the CLI command |
| `ARGUS_QUARRY_CORS_ORIGINS` | _(unset = read-only `*`)_ | Comma-separated studio origins the quarry server allows; required for **Fetch into the pool** (argus-quarry ≥ 0.3.1) |
| `ARGUS_FORGE_BROWSER_URL` | `http://localhost:8103` | URL the **browser** uses to reach the argus-forge training bridge (`/forge`) |
| `ARGUS_PROOF_BROWSER_URL` | `http://localhost:8104` | URL the **browser** uses to reach argus-proof (the `/proof` eval-review view) |
| `ARGUS_DARKROOM_BROWSER_URL` | `http://localhost:8106` | URL the **browser** uses to reach argus-darkroom (the `/darkroom` generation view) |
| `ARGUS_ATLAS_BROWSER_URL` | `http://localhost:8105` | URL the **browser** uses to reach argus-atlas (the `/atlas` map-bake view) |
| `ARGUS_LIGHTBOX_URL`, `ARGUS_CULL_URL`, `ARGUS_SAFELIGHT_URL`, `ARGUS_SIGHTLINE_URL`, `ARGUS_MASK_UI_URL`, `ARGUS_ASSAY_URL`, `ARGUS_PUPPET_UI_URL` | _(empty)_ | Footer links to the standalone demo UIs, to argus-sightline (the `survey` profile, `:3107`), to argus-mask's viewer (the `mask` profile, `:8109`) to argus-assay, argus-mint's UI (`:3108`, also linked from `/darkroom`), and to argus-puppet's demo UI (also linked from `/curate` and `/proof`). A UI left empty gets no link |
| `ARGUS_LENS_API_TOKEN` / `ARGUS_CURATOR_API_TOKEN` / `ARGUS_FORGE_API_TOKEN` / `ARGUS_PROOF_API_TOKEN` | _(unset)_ | Service tokens (argus-cortex ADR-0012). Compose gives each to its service and to the studio's server, which adds it to the writes the browser sends through `/api/svc/<service>`, and to curator's thumbnails; the browser never holds it. Each service refuses every write with 503 while its token is unset, and with 401 when the studio doesn't send it. `LENS_API_TOKEN` is lens's older name. Set them in `.env`: the studio's server can't read the suite file |
| `ARGUS_LENS_URL` / `ARGUS_CURATOR_URL` / `ARGUS_FORGE_URL` / `ARGUS_PROOF_URL` | `http://localhost:810x`; compose `http://argus-<service>:810x` | The **server** URL the studio's server forwards those writes, and curator's thumbnails, to. Not the browser's URL |
| `ARGUS_PLAIN_HTTP_KEY_HOSTS` | compose: the four services' names | Hosts the studio's server may send a token to over plain http, beyond loopback (`host` or `host:port`, comma-separated). Lens, curator, proof, atlas, darkroom and mask read it too: a GPU broker on plain http must be listed, or they send it no token and get no lease from it. Set it in `.env`: compose always gives darkroom and mask a list of their own, which hides the suite file's |
| `ARGUS_STUDIO_TRUSTED_HOSTS` | _(empty)_ | Host names (no port) the studio is browsed by, when that isn't `localhost` or an IP address: the studio's server forwards a write or a curator thumbnail only for its own page, and refuses a DNS name it isn't given here, against DNS rebinding |
| `ARGUS_CSP` | `enforce` | The nonce-based Content-Security-Policy on every page: `enforce`, `report-only` (logs violations to the console) or `off`. X-Frame-Options, nosniff and Referrer-Policy are sent in every mode |
| `DEVMODE` (or `ARGUS_DEVMODE`, which wins) | _(unset)_ | Offers SingGuard's `adult-*` policies on `/curate` and `/darkroom`, and lets curator and darkroom delete anything (darkroom's Delete record / Delete everything). Every delete still asks first. `ARGUS_DEVMODE` is read first, so `ARGUS_DEVMODE=0` turns off a `DEVMODE=1`. `ARGUS_CURATOR_DEVMODE=0` / `ARGUS_DARKROOM_DEVMODE=0` keep the policies without that service's deletes. `/proof`'s purge does not follow this switch: set `PROOF_DEVMODE=1` to open it ([ADR 0017](docs/adr/0017-proof-purge-does-not-follow-devmode.md)) |
| `ARGUS_CURATOR_ALLOW_MOVE` / `ARGUS_CURATOR_ALLOW_DELETE` | _(commented out)_ | Let the curator `move` source images on export / delete any selected image. Uncomment them in `compose.yaml` |
| `ARGUS_CURATOR_UI_MODE` | `demo` | `demo` (bundled sample, no backend) or `live` (real scans/exports) |
| `ARGUS_FORGE_UI_MODE` | curator mode | `/forge`'s own mode: `live` renders configs from real exports via argus-forge |
| `ARGUS_PROOF_UI_MODE` | curator mode | `/proof`'s own mode: `live` lists and replays stored reports from argus-proof |
| `ARGUS_CURATOR_SOURCE_PATH` | *(empty)* | Default source path shown in the folder picker (path inside the curator container). `compose.yaml` sets `/data/images` |
| `ARGUS_CURATOR_OUTPUT_PATH` | *(empty)* | Default export destination (path inside the curator container). `compose.yaml` sets `/data/out` |
| `DATASET_DIR` | `./data` | Host dir mounted at `/data/images` on **both** curator and lens |
| `OUTPUT_DIR` | `./out` | Host dir mounted at `/data/out` on curator (exports) |
| `HF_CACHE_DIR` | `~/.cache/huggingface` | Host Hugging Face cache shared with the backends |
| `CURATOR_CACHE_HOST_DIR` | `~/.cache/argus_curator` | Host curator cache (detector models, scans) mounted into curator |
| `INSIGHTFACE_DIR` | `~/.insightface` | Host InsightFace model dir mounted into curator |
| `ARGUS_LENS_BACKEND` | `hybrid` | argus-lens captioning backend. `hybrid:wd14+openai-compat` = WD14 tags locally + prose from an Ollama/vLLM vision model |
| `ARGUS_LENS_WD14_MODEL_REPO` | _(unset = `SmilingWolf/wd-vit-tagger-v3`)_ | WD14 v3 tagger for lens; `SmilingWolf/wd-eva02-large-tagger-v3` is the most accurate. Lens 0.19 refuses a repo outside SmilingWolf's five pinned v3 taggers unless `ARGUS_LENS_WD14_MODEL_SHA256` and `ARGUS_LENS_WD14_TAGS_SHA256` give its files' SHA-256 |
| `WD14_CACHE_DIR` | `~/.cache/wd14_tagger` | Host WD14 model cache mounted into lens (RW, so a new `ARGUS_LENS_WD14_MODEL_REPO` can download) |
| `ARGUS_LENS_OPENAI_COMPAT_BASE_URL` / `ARGUS_LENS_OPENAI_COMPAT_MODEL` / `ARGUS_LENS_OPENAI_COMPAT_API_KEY` | _(unset)_ | Vision-model endpoint, model and optional key for lens's `openai-compat` prose stage, e.g. `http://<ollama-host>:11434/v1` + `qwen3-vl:8b` |
| `ARGUS_LENS_OPENAI_COMPAT_PROMPT` | `detailed` | Prompt preset (`detailed`, `straightforward`, `descriptive`, `booru`, `count`) or literal text |
| `ARGUS_LENS_REFINE` | _(unset = on)_ | `off` stops lens rewriting its captions with an LLM |
| `ARGUS_LENS_REFINE_MODEL` / `ARGUS_LENS_REFINE_BASE_URL` / `ARGUS_LENS_REFINE_API_KEY` | `qwen3:8b` / `http://ollama:11434/v1` (the bundled Ollama) / _(unset)_ | Chat model that rewrites lens's training captions; every rewrite is validated and falls back to the deterministic caption. The `ollama-pull` job pulls `ARGUS_LENS_REFINE_MODEL` |
| `ARGUS_LENS_REFINE_VARIANTS` | `training,training_prose` | Variants lens refines; add `identity,wardrobe,setting,action` for cleaner category captions |
| `ARGUS_LENS_IDLE_UNLOAD_S` | _(unset)_ | Lens frees its VRAM after this many idle seconds when it shares a GPU with ComfyUI |
| `ARGUS_GPU_BROKER_URL` / `ARGUS_GPU_BROKER_TOKEN` | _(unset)_ | argus-iris, the suite's GPU broker: lens, curator, proof, atlas, darkroom and mask ask it for each lease, with the lock file as its fallback. Unset, nothing is gated |
| `ARGUS_GPU_COORDINATOR` | _(unset)_ | An override: `lease` makes lens and curator take turns through the lock file on a GPU host with no broker. It wins over a broker URL, so leave it unset with one |
| `IMMICH_URL` / `IMMICH_API_KEY` | _(unset)_ | Enable the Immich integration on argus-lens (album captioning + pull-to-dataset) |
| `DEM_DIR` | `./dem` | Host dir of DEMs and vector layers, mounted at `/data/dem` on argus-atlas |
| `ARGUS_COMFYUI_URL` | `http://host.docker.internal:8188` | The ComfyUI proof, atlas and darkroom render with, as the container reaches it. `COMFYUI_BASE_URL` is the older name, still read |
| `ARGUS_NUDENET_URL` | `http://nudenet:8080` | The suite's one NudeNet: argus-retina's 640m on the CPU, the bundled `nudenet` service, for curator, darkroom and proof. Each reads its own variable first (`ARGUS_CURATOR_NUDENET_URL`, `ARGUS_DARKROOM_NUDENET_URL`, `ARGUS_PROOF_NUDENET_URL`); a blank one falls through to this, and `off` switches the check off for that service. 640m scores differently from the upstream 320n image it replaced, so recheck any cutoff tuned on 320n |
| `ARGUS_CURATOR_ERAX_URL` / `ARGUS_CURATOR_SINGGUARD_URL` | _(empty)_ | Optional curator detectors. Neither server is bundled |
| `ARGUS_ATLAS_ALLOW_BAKE` / `ARGUS_ATLAS_ALLOW_OSM` | _(unset)_ | Let argus-atlas bake on the GPU / fetch OSM from Overpass; both off by default |
| `ARGUS_SINGGUARD_URL` (or darkroom's own `ARGUS_DARKROOM_SINGGUARD_URL`; `SINGGUARD_URL` and `DARKROOM_SINGGUARD_URL` are the older names) | _(empty)_ | **Required** by argus-darkroom, which won't start without it. The other darkroom settings are in `.env.example` |
| `DARKROOM_MODELS_DIR` | `MODELS_DIR` | The folder ComfyUI lists models from, mounted read-only on argus-darkroom |
| `MASK_PUBLISH` | `127.0.0.1:8109` | Host address and port for argus-mask. Loopback by default: mask has no authentication. The `ARGUS_MASK_*` settings are in `.env.example` |
| `DARKROOM_PUBLISH` | `127.0.0.1:8106` | Host address and port for argus-darkroom. Loopback by default: darkroom is not for public hosting |
| `ATLAS_RECIPES_DIR` | `./recipes` | Host dir of style recipes, mounted read-only at `/data/recipes` on argus-atlas for its CLI; no API route reads them |
| `ARGUS_LENS_SOURCE_PATH` | `/data` | Root the caption page's folder picker browses on lens (`GET /folders`), and the fence for folder and manifest captioning. `/data` covers curator's exports, whose manifests lens captions; `/data/images` keeps captioning off the exports and the quarry pool |
| `ARGUS_LENS_ALLOWED_BACKENDS` | `ARGUS_LENS_BACKEND` | Backends a caption request may switch lens to (comma-separated). Unset or empty allows only `ARGUS_LENS_BACKEND`, so list any others, including the hosted ones that send the image to a provider |
| `ARGUS_ADMIN_TOKEN` | _(unset)_ | Bearer token for lens's `POST /admin/unload`, which argus-iris calls to free VRAM. Unset, lens refuses the route (503) on every bind address, so iris can't evict it; a `LENS_TAG` older than 0.18 leaves it open to anyone who reaches lens |
| `CURATOR_TAG` / `LENS_TAG` / `QUARRY_TAG` / `FORGE_TAG` / `PROOF_TAG` / `ATLAS_TAG` / `DARKROOM_TAG` / `SURVEY_TAG` / `SIGHTLINE_TAG` / `MASK_TAG` / `PUPPET_TAG` / `OLLAMA_TAG` | the checked release for each (see [the table above](#whole-suite-in-one-stack-recommended)) | Image tag per backend on the default pull path. `latest` follows each repo's newest release |
| `ARGUS_LENS_CORS_ORIGINS` | _(unset)_ | Comma-separated browser origins lens accepts. Unset means `http://localhost:3000` only, and lens refuses writes from any unlisted origin with a 403, so set this for a LAN or public studio. Keep localhost in the list |
| `LENS_EXTRAS` | `server,local` | pip extras for a **source build** only (`-f compose.build.yaml`); ignored on the default pull path (`server,openai,replicate` for a cloud-only image) |
| `PROOF_EXTRAS` | `server,cli` | pip extras for a **source build** only (`-f compose.build.yaml`); `server,cli,score` adds the identity/quality/safety scorer stack |
| `FRONTEND_PORT` / `LENS_PORT` / `CURATOR_PORT` | `3000` / `8100` / `8101` | Host ports |
| `FRONTEND_PUBLISH` / `SIGHTLINE_PUBLISH` | `127.0.0.1:<FRONTEND_PORT>` / `127.0.0.1:<SIGHTLINE_PORT>` | Host address and port for the studio frontend and for argus-sightline. Loopback by default, like the backends whose dev-mode and live controls their pages carry |
| `QUARRY_SERVER_PORT` / `FORGE_PORT` / `PROOF_PORT` / `ATLAS_PORT` | `8102` / `8103` / `8104` / `8105` | Host ports |
| `LENS_PUBLISH` / `CURATOR_PUBLISH` / `QUARRY_SERVER_PUBLISH` / `FORGE_PUBLISH` / `PROOF_PUBLISH` / `ATLAS_PUBLISH` / `SURVEY_PUBLISH` | `127.0.0.1:<its *_PORT>` | Host address and port for each backend. Loopback by default: only lens, curator, forge and proof take a token, and only on writes, so a published backend lets anyone who reaches it read it, and the others let them caption, purge and (with `DEVMODE`) delete. See [Opening the studio from another machine](#opening-the-studio-from-another-machine) |

The `ARGUS_*` frontend variables are resolved **per request** from the container's
environment, not baked into the client bundle, so `docker compose up -d frontend`
applies a change without a rebuild — one published image deploys to any origin.

### Renamed settings

A service's own setting is now named `ARGUS_<SERVICE>_<NAME>` ([argus-cortex ADR-0010](https://github.com/smk762/argus-cortex/blob/dev/docs/adr/0010-name-service-variables-argus-service-and-declare-them.md)). An existing `.env` keeps working: compose reads the new name first, then the old one. Each container gets only the new name, and an image from before its rename ignores that without a word, which can leave a guard off. So a `*_TAG` in your `.env` must be at least curator 0.29.0, lens 0.20.0, forge 0.5.0, atlas 0.7.0, quarry 0.7.0, proof 0.11.0 and survey 0.5.0.

| Service | Old name in `.env` | New name |
|---|---|---|
| lens | `ARGUS_BACKEND`, `ARGUS_ALLOWED_BACKENDS`, `ARGUS_IDLE_UNLOAD_S`, `ARGUS_REFINE`, `ARGUS_REFINE_*`, `ARGUS_OPENAI_COMPAT_*` | `ARGUS_LENS_…` in place of `ARGUS_…` |
| lens | `WD14_MODEL_REPO`, `WD14_MODEL_SHA256`, `WD14_TAGS_SHA256` | `ARGUS_LENS_WD14_…` |
| lens | `LENS_CORS_ORIGINS`, `LENS_TRUSTED_HOSTS`, `LENS_SOURCE_PATH`, `LENS_URL_ALLOWED_HOSTS`, `LENS_URL_FETCH` | `ARGUS_LENS_…` |
| curator | `CURATOR_CORS_ORIGINS`, `CURATOR_TRUSTED_HOSTS`, `CURATOR_DEVMODE` | `ARGUS_CURATOR_…` |
| quarry | `QUARRY_MAX_GB`, `QUARRY_ALLOW_FETCH`, `QUARRY_CORS_ORIGINS` | `ARGUS_QUARRY_…` |
| quarry | `COMMONS_USER_AGENT` | `ARGUS_QUARRY_USER_AGENT` |
| forge | `FORGE_CORS_ORIGINS` | `ARGUS_FORGE_CORS_ORIGINS` |
| proof | `PROOF_BACKEND`, `PROOF_NUDENET_URL` | `ARGUS_PROOF_…` |
| atlas | `ATLAS_ALLOW_BAKE`, `ATLAS_ALLOW_OSM`, `ATLAS_OVERPASS_URL`, `ATLAS_CORS_ORIGINS` | `ARGUS_ATLAS_…` |
| survey | `SURVEY_ALLOW_PROCESS`, `SURVEY_CORS_ORIGINS` | `ARGUS_SURVEY_…` |
| darkroom | `DARKROOM_SINGGUARD_URL`, `DARKROOM_NUDENET_URL`, `DARKROOM_AGE_URL`, `DARKROOM_OLLAMA_URL`, `DARKROOM_OLLAMA_MODEL`, `DARKROOM_MINOR_EXPOSED`, `DARKROOM_THINKING`, `DARKROOM_DEFAULT_CHECKPOINT`, `DARKROOM_ALLOW_NSFW`, `DARKROOM_READ_ONLY`, `DARKROOM_DEVMODE`, `DARKROOM_CORS_ORIGINS` | `ARGUS_DARKROOM_…` |
| mask | `MASK_DRIVER`, `MASK_A2F_URL`, `MASK_FPS`, `MASK_CORS_ORIGINS`, `MASK_READ_ONLY`, `MASK_TTS_URL`, `MASK_TTS_VOICE` | `ARGUS_MASK_…` |
| puppet | `PUPPET_READ_ONLY`, `PUPPET_CORS_ORIGINS` | `ARGUS_PUPPET_…` |

What only compose reads keeps its name: `*_TAG`, `*_PORT`, `*_PUBLISH`, `*_EXTRAS`, `PROOF_DEVMODE` and the host directories (`QUARRY_HOME`, `ATLAS_RECIPES_DIR`, `WD14_CACHE_DIR`). Running an older release without compose, use the old name.

### File ownership

The images don't run as root: lens, curator, forge, proof and atlas run as uid 1000, survey as `UID:GID` from `.env` (1000:1000 by default) and quarry as uid 10001. Forge before 0.5.0 and atlas before 0.7.0 ran as root, so after moving up from those, files they wrote and directories Docker created for them belong to root, and a write to them fails with a permission error. Hand them over once, with your own `OUTPUT_DIR` and `DEM_DIR` if you set them:

```bash
sudo find ./out ./dem -user root -exec chown -h 1000:1000 {} +
```

On a new checkout, create them before the first `up` (`mkdir -p out dem`), or Docker makes them as root. If your own uid isn't 1000, make both writable by uid 1000.

### Opening the studio from another machine

The browser calls each backend itself (ADR 0002), and the frontend and backends
listen on `127.0.0.1` (ADR 0014). With `FRONTEND_PUBLISH` set, a browser on another
machine can load the studio on `:3000`, but `http://localhost:8101` from there is
that machine's own loopback, so every call fails until the backends are reachable
from it. Two setups work:

- **A reverse proxy (any untrusted network).** Run one proxy on the compose host
  that adds authentication and fronts the frontend **and every backend the studio
  uses**, each under a path prefix on the proxy's origin (below). Leave each
  `*_PUBLISH` (and `FRONTEND_PUBLISH`) unset, so only the proxy reaches them,
  and set each `ARGUS_*_BROWSER_URL` to its prefix. Same origin means no CORS changes.
  Add the proxy's host name to `ARGUS_STUDIO_TRUSTED_HOSTS`, or the studio's
  server refuses the lens, curator, forge and proof writes the page sends it, and
  curator's thumbnails, and keep the proxy's prefixes off `/api/svc`, where the studio takes those.
- **A trusted LAN.** Publish the frontend and each backend on the host's LAN address
  (`FRONTEND_PUBLISH=203.0.113.10:3000`, `LENS_PUBLISH=203.0.113.10:8100`, and
  so on for `CURATOR_`, `QUARRY_SERVER_`, `FORGE_`, `PROOF_`, `ATLAS_` and
  `SURVEY_`), set each `ARGUS_*_BROWSER_URL` to `http://203.0.113.10:<port>`,
  and add the studio's origin to each `*_CORS_ORIGINS`. Anyone on that network can then call the backends directly,
  and write to lens, curator, forge and proof through the studio's `/api/svc`, which adds their tokens: its
  `Origin` check stops other sites' pages, not a script, which can send any `Origin`. Curator's thumbnails
  are served there too, token or not.
  Never set `DEVMODE` on such a stack. Leave `ARGUS_CURATOR_ALLOW_DELETE`, `ARGUS_CURATOR_ALLOW_MOVE` and `ARGUS_ATLAS_ALLOW_BAKE` off: with them on, anyone on the LAN can delete or move curator's files, or bake maps on the GPU. Set `ARGUS_ADMIN_TOKEN` before publishing `argus-lens` (lens refuses `POST /admin/unload` with 503 when it is unset; a `LENS_TAG` older than 0.18 leaves it open). Note that curator still permits **Delete under-18 exposed** (`POST /scan/{id}/delete`) even without `ARGUS_CURATOR_ALLOW_DELETE` or `DEVMODE` (images ≥ 0.26 require `ARGUS_CURATOR_API_TOKEN` for writes).

Loopback stops the network, not a page in your own browser (ADR 0015). Lens,
curator, forge, proof, atlas and darkroom refuse a cross-site write and a
DNS-rebound host themselves (argus-cortex's `cross_site_refuse`). Quarry wants its
token on a fetch. Survey has neither check, so leave `ARGUS_SURVEY_ALLOW_PROCESS`
off while you browse other sites.

Behind a reverse proxy, give each service a **path prefix** on the proxy's origin:

```bash
ARGUS_CURATOR_BROWSER_URL=/api/curator   # browser calls /api/curator/scan/folder
ARGUS_LENS_BROWSER_URL=/api/lens
```

An **empty string** means the origin root (`/scan/folder` instead of
`http://host:8101/scan/folder`). That works for at most one backend: every
service exposes `/health`, curator and lens both expose `/folders`, and curator
and quarry both expose `/thumb`, so a shared root is ambiguous. Use prefixes when
more than one service sits behind the proxy.

Name the proxy's origin (`https://studio.example.org`) in `ARGUS_ATLAS_CORS_ORIGINS` and
`ARGUS_DARKROOM_CORS_ORIGINS`. The browser writes to those two directly, and they refuse a write from a DNS name they
aren't given with a 403, even on the page's own origin (atlas since 0.7.0). For lens, curator, forge and proof, put
the host name (no port) in `ARGUS_STUDIO_TRUSTED_HOSTS`: their writes go through the studio's server.

A proxy must pass the page's `Content-Security-Policy` header through untouched.
Each page carries a per-request nonce, and the inline script that hands the
browser its config needs it. If a proxy replaces or rewrites the policy, that
script is blocked, and the page falls back to localhost demo defaults with a
console error. Set `ARGUS_CSP` instead of overriding the header.

These variables were `ARGUS_<SERVICE>_URL` (and `ARGUS_MASK_URL`) before the
rename. That name is now the suite-wide **server** URL of each service
([argus-cortex `peers`](https://github.com/smk762/argus-cortex)), so `compose.yaml`
no longer reads it for the frontend: rename the lines in your `.env`
([CHANGELOG](CHANGELOG.md) has the table). Outside this compose file the frontend
still accepts an old name whose value is a path (`/api/lens`), with a deprecation
warning in its log; an absolute URL or an empty value under an old name is ignored,
and the log says so.

The pre-existing `NEXT_PUBLIC_*` names are still honoured as a fallback for older
`.env` files. The one rename that is not a straight prefix swap:
`NEXT_PUBLIC_API_URL` is now `ARGUS_LENS_BROWSER_URL`.

The repo-root `.env` is read by **`docker compose`**. A host `npm run dev` does
not see it — put local overrides in `frontend/.env.local`.

## Parameters

All captioning parameters are exposed in the UI with inline documentation:

| Parameter | Default | Description |
|---|---|---|
| `target_style` | `photo` | `photo` for realism models, `anime` for booru-tagged models |
| `target_backend` | `sdxl` | Diffusion backend — determines CLIP/T5 token budget (60–200 tokens) |
| `target_category` | `identity` | Which category variant becomes `final_caption` |
| `prose_enrichment` | `true` | Append novel prose-derived tokens to training variant at lowest priority |

## Related

- [argus-lens](https://github.com/smk762/argus-lens) — captioning engine, CLI, and server for the main page. For a whole library at scale (caption once, group by identity/wardrobe/setting/action, flag multi-person images, export SDXL and Flux datasets), see its [curate-index workflow](https://github.com/smk762/argus-lens/blob/main/workflows/README.md)
- [argus-curator](https://github.com/smk762/argus-curator) — dataset curation CLI and HTTP server for `/curate`
- [argus-quarry](https://github.com/smk762/argus-quarry) — provenance-first PD/CC0 image acquisition (the `gallery` compose profile)
- [argus-forge](https://github.com/smk762/argus-forge) — training bridge: curated exports → ready-to-run LoRA training configs (the `forge` profile)
- [argus-proof](https://github.com/smk762/argus-proof) — post-training LoRA evaluation and optimisation (the `proof` profile; [epic](https://github.com/smk762/argus-studio/issues/6))
- [argus-darkroom](https://github.com/smk762/argus-darkroom) — guarded image generation: a check before, two after, and a record of every attempt
- [argus-atlas](https://github.com/smk762/argus-atlas) — georeferenced fantasy-map overlays from real terrain: DEM in, PMTiles out (the `atlas` profile)
- [argus-mask](https://github.com/smk762/argus-mask) — a talking face: audio in, animation frames out, rendered by its own LAN viewer (the `mask` profile)

## License

MIT
