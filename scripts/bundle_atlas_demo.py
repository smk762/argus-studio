"""Bundle recorded argus-atlas jobs for the static demo (frontend/public/demo/atlas/).

Run with an interpreter that has argus-atlas installed (the sidecar contract is
read and re-served through argus-atlas's own JobStore, so the bundled JSON is
exactly what GET /jobs and GET /jobs/{id} would return for these jobs):

    ~/argus-atlas/.venv/bin/python scripts/bundle_atlas_demo.py \
        --job /maps/areas/iceland/antique/antique-7-56-34 \
        --job /maps/areas/reunion/tolkien/tolkien-11-1339-1146 --archive

Writes jobs.json, <id>/job.json, every control and the painted image as WebP
(re-encoded with ImageMagick from the job's own PNGs, same pixel grid), the
job's labels.geojson when it has place names (what GET /jobs/{id}/labels
serves), and fantasy.pmtiles only for jobs passed with --archive.

Absolute paths in the sidecar are host details, not part of the demo: paths
inside the job dir become relative to it, sibling chunks become ../<job>/...,
inputs under --inputs-root become relative to it (as POST /controls names
them), and anything else is cut to its file name. That holds for a mapping's
keys as well as its values, and for a path inside a longer string (an option's
value, a file: URL, an error message). Web URLs are kept.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from argus_atlas.jobs import JobStore
from argus_cortex.fs import safe_join  # argus-atlas depends on argus-cortex

MAGICK_TIMEOUT_S = 300  # for one image; a control or fantasy render converts in seconds

# An absolute path inside a longer string. A web URL is matched first, so its path is kept; a quoted path may hold
# spaces; and a slash after a word, `.`, `~` or `<` belongs to a relative path, a ratio or a closing tag.
EMBEDDED_PATH = re.compile(
    r"""(?P<url>\b(?!file:)[A-Za-z][\w+.-]*://[^\s"'<>]+)"""
    r"""|(?:\bfile:(?://[\w.-]*(?=/))?)?"""
    r"""(?:(?<=')(?P<single>/[^'\n]+)(?=')|(?<=")(?P<double>/[^"\n]+)(?=")"""
    r"""|(?<![\w.~<])(?P<bare>/+[^\s/"'<>|;:,()\[\]{}][^\s"'<>|;:,()\[\]{}]*))"""
)


def scrub_paths(node: Any, job_dir: str, inputs_root: str) -> Any:
    """Rewrite every absolute path string in a dumped sidecar (see the module docstring)."""
    if isinstance(node, dict):
        out: dict[Any, Any] = {}
        for k, v in node.items():
            key = scrub_paths(k, job_dir, inputs_root)
            if key in out:
                # Two paths outside the known roots with one file name: dropping either would lose data.
                raise ValueError(f"two keys of a sidecar mapping both scrub to {key!r}")
            out[key] = scrub_paths(v, job_dir, inputs_root)
        return out
    if isinstance(node, list):
        return [scrub_paths(v, job_dir, inputs_root) for v in node]
    if not isinstance(node, str):
        return node
    # A trailing slash must not break the prefix match, and an empty root must
    # not match every absolute path (that would publish host paths in the bundle).
    job_dir = job_dir.rstrip("/")
    inputs_root = inputs_root.rstrip("/")
    text = scrub_path(node, job_dir, inputs_root) if node.startswith("/") else node

    def embedded(match: re.Match[str]) -> str:
        path = match["single"] or match["double"] or match["bare"]
        return scrub_path(path, job_dir, inputs_root) if path else match[0]

    text = EMBEDDED_PATH.sub(embedded, text)
    for root in (job_dir, inputs_root):
        if root and root + "/" in text:
            # In a form the pattern doesn't know: stop rather than publish it.
            raise ValueError(f"a sidecar string still names {root} after scrubbing: {text!r}")
    return text


def scrub_path(path: str, job_dir: str, inputs_root: str) -> str:
    """One absolute path as the bundle names it (the roots have no trailing slash)."""
    if job_dir and path.startswith(job_dir + "/"):
        return path[len(job_dir) + 1 :]
    parent = job_dir.rsplit("/", 1)[0] if job_dir else ""
    if parent and path.startswith(parent + "/"):
        return "../" + path[len(parent) + 1 :]
    if inputs_root and path.startswith(inputs_root + "/"):
        return path[len(inputs_root) + 1 :]
    return Path(path).name


def recorded_dir(sidecar: dict[str, Any]) -> str:
    """Where the job dir sat on the recording host, found in its own GDAL argv ("" if never named)."""
    marker = f"/{sidecar['job_id']}/"
    for cmd in sidecar.get("commands") or []:
        for arg in cmd.get("argv") or []:
            if isinstance(arg, str) and arg.startswith("/") and marker in arg:
                return arg[: arg.index(marker) + len(marker) - 1]
    return ""


def overlap(out: Path, jobs: list[str]) -> str | None:
    """The first --job whose directory is --out, holds it, or sits inside it (None when none does)."""
    resolved = out.resolve()
    for job in jobs:
        src = Path(job).resolve()
        if resolved == src or resolved in src.parents or src in resolved.parents:
            return job
    return None


def shared_name(jobs: list[str]) -> str | None:
    """The first job id two --job dirs share (None when each has its own): the bundle holds one dir per id."""
    seen: set[str] = set()
    for job in jobs:
        name = Path(job).name
        if name in seen:
            return name
        seen.add(name)
    return None


def swap_in(built: Path, out: Path) -> None:
    """Put the finished bundle at `out`. The old one is removed only once the new one is in place."""
    old = None
    if out.exists():
        old = Path(tempfile.mkdtemp(prefix=f".{out.name}.old-", dir=out.parent))
        os.replace(out, old / out.name)
    try:
        os.replace(built, out)
    except BaseException:
        if old is not None:
            os.replace(old / out.name, out)
            old.rmdir()
        raise
    if old is not None:
        shutil.rmtree(old)


def main() -> None:
    # No abbreviations: --archive is paired with its --job by scanning argv for the
    # exact tokens below, which `--arch` or `--jo PATH` would silently miss.
    ap = argparse.ArgumentParser(allow_abbrev=False)
    ap.add_argument("--job", action="append", required=True, help="a job dir (repeatable)")
    ap.add_argument("--archive", action="store_true", help="also bundle the PMTiles of the --job before it")
    ap.add_argument("--out", default="frontend/public/demo/atlas")
    ap.add_argument("--quality", type=int, default=72, help="WebP quality of the painted image")
    ap.add_argument("--control-quality", type=int, default=50, help="WebP quality of the GDAL controls")
    ap.add_argument("--inputs-root", default="/data/dem", help="the recording host's ATLAS_DEM_DIR")
    args = ap.parse_args()

    # --archive applies to the --job just before it.
    raw = sys.argv[1:]
    with_archive: set[str] = set()
    last = None
    for i, tok in enumerate(raw):
        if tok == "--job" and i + 1 < len(raw):
            last = Path(raw[i + 1]).name
        elif tok.startswith("--job="):
            last = Path(tok.split("=", 1)[1]).name
        elif tok == "--archive":
            if not last:
                ap.error("--archive applies to the --job before it; put it after a --job")
            with_archive.add(last)

    final = Path(args.out)
    clash = overlap(final, args.job)
    if clash:
        ap.error(f"--out {final} overlaps --job {clash}: replacing the bundle would delete the recording")
    twice = shared_name(args.job)
    if twice:
        ap.error(f"two --job dirs are named {twice}: the name is the job's id in the bundle, so each needs its own")
    # Built beside the old bundle and swapped in at the end, so a run that fails
    # part-way (a missing tile, no `magick`) leaves the old bundle as it was.
    final.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, tempfile.TemporaryDirectory(
        prefix=f".{final.name}.new-", dir=final.parent
    ) as staging:
        root = Path(tmp)
        out = Path(staging) / final.name
        out.mkdir()
        for job in args.job:
            (root / Path(job).name).symlink_to(Path(job).resolve(), target_is_directory=True)
        store = JobStore(root)
        digests = store.list()
        (out / "jobs.json").write_text(json.dumps({"jobs": [d.model_dump(mode="json") for d in digests]}))
        for d in digests:
            src = store.dir(d.job_id)
            sidecar = store.load(d.job_id)
            dst = out / d.job_id
            dst.mkdir()
            dumped = sidecar.model_dump(mode="json")
            dumped = scrub_paths(dumped, recorded_dir(dumped), args.inputs_root.rstrip("/"))
            envelope = {"job_id": sidecar.job_id, "status": sidecar.status, "sidecar": dumped}
            (dst / "job.json").write_text(json.dumps(envelope))
            labels = store.labels_path(d.job_id) if hasattr(store, "labels_path") else None
            # The accessor names the path whether or not the job wrote any labels.
            if labels is not None:
                labels_path = Path(labels)
                if labels_path.is_symlink() or labels_path.exists():
                    try:
                        rel_labels = labels_path.relative_to(src)
                    except ValueError as exc:
                        raise ValueError(f"labels: {labels_path} is outside {src}") from exc
                    safe_labels = safe_join(src, str(rel_labels), label="labels")
                    if safe_labels.is_file():
                        shutil.copy2(safe_labels, dst / "labels.geojson")
            kinds = dict(sidecar.controls)
            if sidecar.bake:
                kinds["fantasy"] = sidecar.bake.image
            # A sidecar is a file from another host, and what it names lands in a public bundle: safe_join
            # refuses a path that leaves the job dir (absolute, `..`, or a symlink out of it).
            for kind, ref in kinds.items():
                # ImageMagick, so the script needs nothing beyond argus-atlas's own venv.
                if Path(kind).name != kind:
                    raise ValueError(f"the sidecar names a control {kind!r}, which is not a file name")
                quality = args.quality if kind == "fantasy" else args.control_quality
                # Read here and piped in as a PNG: magick expands `[0]`, `*` and `?` in a file name, which would
                # reach a symlink safe_join refused, and it renders an SVG named .png with the host files it links.
                with safe_join(src, ref.path, label="image").open("rb") as image:
                    subprocess.run(
                        ["magick", "png:-", "-quality", str(quality),
                         "-define", "webp:method=6", str(dst / f"{kind}.webp")],
                        stdin=image,
                        check=True,
                        timeout=MAGICK_TIMEOUT_S,
                    )
            if d.job_id in with_archive and sidecar.tiles:
                shutil.copy2(safe_join(src, sidecar.tiles.archive.path, label="archive"), dst / "fantasy.pmtiles")
        swap_in(out, final)


if __name__ == "__main__":
    main()
