"""bundle_atlas_demo.py must not lose data (audit pack-argus-studio-ef86bf4177).

argus-atlas is not installed where these run, so its JobStore is stubbed: the
tests cover what the script does around it, not the sidecar contract. Its
argus-cortex is used when it is installed, and has a stand-in when it isn't.
"""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import types
from pathlib import Path

import pytest


class Digest:
    def __init__(self, job_id: str) -> None:
        self.job_id = job_id

    def model_dump(self, mode: str = "json") -> dict[str, str]:
        return {"job_id": self.job_id}


class Sidecar:
    status = "done"
    controls: dict[str, object] = {}
    bake = None
    tiles = None

    def __init__(self, job_id: str) -> None:
        self.job_id = job_id

    def model_dump(self, mode: str = "json") -> dict[str, object]:
        return {"job_id": self.job_id, "commands": []}


class FakeStore:
    fail = False

    def __init__(self, root: Path) -> None:
        self.root = Path(root)

    def list(self) -> list[Digest]:
        return [Digest(p.name) for p in sorted(self.root.iterdir())]

    def dir(self, job_id: str) -> Path:
        return self.root / job_id

    def labels_path(self, job_id: str) -> Path:
        return self.dir(job_id) / "labels.geojson"

    def load(self, job_id: str) -> Sidecar:
        if self.fail:
            raise RuntimeError("sidecar did not validate")
        return Sidecar(job_id)


def stand_in_safe_join(root: Path, user_path: str, *, label: str) -> Path:
    """Refuses what these tests feed argus_cortex.fs.safe_join, which has its own tests."""
    path = Path(user_path)
    resolved = (root / path).resolve()
    if path.is_absolute() or ".." in path.parts or not resolved.is_relative_to(root.resolve()):
        raise ValueError(f"{label}: is outside its root")
    return resolved


@pytest.fixture
def bundle(monkeypatch: pytest.MonkeyPatch):
    package = types.ModuleType("argus_atlas")
    jobs = types.ModuleType("argus_atlas.jobs")
    jobs.JobStore = FakeStore
    monkeypatch.setitem(sys.modules, "argus_atlas", package)
    monkeypatch.setitem(sys.modules, "argus_atlas.jobs", jobs)
    if importlib.util.find_spec("argus_cortex") is None:
        fs = types.ModuleType("argus_cortex.fs")
        fs.safe_join = stand_in_safe_join
        monkeypatch.setitem(sys.modules, "argus_cortex", types.ModuleType("argus_cortex"))
        monkeypatch.setitem(sys.modules, "argus_cortex.fs", fs)
    monkeypatch.setattr(FakeStore, "fail", False)
    spec = importlib.util.spec_from_file_location("bundle_atlas_demo", Path(__file__).with_name("bundle_atlas_demo.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    def run(*argv: str) -> None:
        monkeypatch.setattr(sys, "argv", ["bundle_atlas_demo.py", *argv])
        module.main()

    return run


def job(tmp_path: Path, name: str = "j1") -> Path:
    path = tmp_path / "runs" / name
    path.mkdir(parents=True)
    (path / "sidecar.json").write_text("{}")
    return path


def old_bundle(tmp_path: Path) -> Path:
    out = tmp_path / "public" / "atlas"
    (out / "old").mkdir(parents=True)
    (out / "jobs.json").write_text("old")
    return out


def test_failed_run_keeps_the_old_bundle(bundle, tmp_path: Path) -> None:
    out = old_bundle(tmp_path)
    FakeStore.fail = True
    with pytest.raises(RuntimeError):
        bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"
    assert (out / "old").is_dir()
    assert [p.name for p in out.parent.iterdir()] == ["atlas"]


@pytest.mark.parametrize("out", ["runs", "runs/j1", "runs/j1/bundle"])
def test_refuses_an_out_that_overlaps_a_job(bundle, tmp_path: Path, out: str) -> None:
    src = job(tmp_path)
    with pytest.raises(SystemExit):
        bundle("--job", str(src), "--out", str(tmp_path / out))
    assert (src / "sidecar.json").read_text() == "{}"


def test_replaces_the_old_bundle_once_every_job_is_written(bundle, tmp_path: Path) -> None:
    out = old_bundle(tmp_path)
    bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert sorted(p.name for p in out.iterdir()) == ["j1", "jobs.json"]
    assert (out / "j1" / "job.json").is_file()
    assert [p.name for p in out.parent.iterdir()] == ["atlas"]


def test_writes_a_first_bundle(bundle, tmp_path: Path) -> None:
    out = tmp_path / "public" / "demo" / "atlas"
    bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert (out / "jobs.json").is_file()


def test_a_hung_image_conversion_times_out(bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Audit pack-argus-studio-195dbdb0f0: `magick` was waited on forever.
    out = old_bundle(tmp_path)
    src = job(tmp_path)
    (src / "hillshade.png").write_text("png")
    monkeypatch.setattr(Sidecar, "controls", {"hillshade": types.SimpleNamespace(path="hillshade.png")})

    def hang(cmd: list[str], *, timeout: float | None = None, **_: object) -> None:
        assert timeout is not None, "waited on with no timeout"
        raise subprocess.TimeoutExpired(cmd, timeout)

    monkeypatch.setattr(subprocess, "run", hang)
    with pytest.raises(subprocess.TimeoutExpired):
        bundle("--job", str(src), "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"


def test_scrubs_a_host_path_used_as_a_key(bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    # Audit pack-argus-studio-1094ddb775: keys were copied as they were, so a path there was published.
    out = tmp_path / "public" / "atlas"
    dumped = {"job_id": "j1", "commands": [], "sources": {"/home/someone/dem/a.tif": {"/data/dem/b.tif": 1}, "crs": "x"}}
    monkeypatch.setattr(Sidecar, "model_dump", lambda self, mode="json": dumped)
    bundle("--job", str(job(tmp_path)), "--out", str(out))
    sidecar = json.loads((out / "j1" / "job.json").read_text())["sidecar"]
    assert sidecar["sources"] == {"a.tif": {"b.tif": 1}, "crs": "x"}


def test_keys_that_scrub_to_one_name_are_refused(bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    out = old_bundle(tmp_path)
    dumped = {"job_id": "j1", "commands": [], "sources": {"/home/a/x.tif": 1, "/home/b/x.tif": 2}}
    monkeypatch.setattr(Sidecar, "model_dump", lambda self, mode="json": dumped)
    with pytest.raises(ValueError, match="x.tif"):
        bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"


# Audit pack-argus-studio-cbaf3abe15: only a string that began with a slash was scrubbed.
@pytest.mark.parametrize(
    ("recorded", "published"),
    [
        ("file:///home/someone/dem/a.tif", "a.tif"),
        ("file://localhost/home/someone/a.tif", "a.tif"),
        ("--input /home/someone/a.tif --tr 1", "--input a.tif --tr 1"),
        ("SOURCE=/data/dem/iceland/b.tif", "SOURCE=iceland/b.tif"),
        ("cannot open '/home/some one/a b.tif': no such file", "cannot open 'a b.tif': no such file"),
        ("/maps/j1/c.tif and /home/someone/a.tif", "c.tif and a.tif"),
        ("read /maps/j1/c.tif, /maps/j0/d.tif", "read c.tif, ../j0/d.tif"),
        ("PATH=/home/someone/bin:/usr/bin", "PATH=bin:bin"),
        # Not host paths.
        ("https://example.org/data/a.tif", "https://example.org/data/a.tif"),
        ('<a href="https://example.org/x">x</a>', '<a href="https://example.org/x">x</a>'),
        ("8/111/65", "8/111/65"),
        ("sdxl/model.safetensors at 3 m/s", "sdxl/model.safetensors at 3 m/s"),
        ("../j0/d.tif", "../j0/d.tif"),
    ],
)
def test_scrubs_a_host_path_inside_a_longer_string(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, recorded: str, published: str
) -> None:
    out = tmp_path / "public" / "atlas"
    dumped = {"job_id": "j1", "commands": [{"argv": ["gdal", "/maps/j1/c.tif"]}], "note": recorded}
    monkeypatch.setattr(Sidecar, "model_dump", lambda self, mode="json": dumped)
    bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert json.loads((out / "j1" / "job.json").read_text())["sidecar"]["note"] == published


def test_a_known_root_left_after_scrubbing_is_refused(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    out = old_bundle(tmp_path)
    dumped = {"job_id": "j1", "commands": [], "note": "-I/data/dem/a.tif"}
    monkeypatch.setattr(Sidecar, "model_dump", lambda self, mode="json": dumped)
    with pytest.raises(ValueError, match="still names /data/dem"):
        bundle("--job", str(job(tmp_path)), "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"


def test_two_jobs_with_one_name_are_refused(
    bundle, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    # Audit pack-argus-studio-29081bf0be: the second symlink raised FileExistsError.
    out = old_bundle(tmp_path)
    first, second = job(tmp_path / "a", "map1"), job(tmp_path / "b", "map1")
    with pytest.raises(SystemExit):
        bundle("--job", str(first), "--job", str(second), "--out", str(out))
    assert "two --job dirs are named map1" in capsys.readouterr().err
    assert (out / "jobs.json").read_text() == "old"


@pytest.fixture
def no_magick(monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    ran: list[list[str]] = []
    monkeypatch.setattr(subprocess, "run", lambda cmd, **_: ran.append(cmd))
    return ran


# Audit pack-argus-studio-2d900c5f50: a sidecar's paths were joined unchecked, so it could publish any file.
# `up/secret.png` leaves through a linked directory (pack-argus-studio-d3ac27410c: the stand-in passed it).
@pytest.mark.parametrize("path", ["../secret.png", "/etc/hostname", "link.png", "up/secret.png"])
def test_an_image_outside_the_job_is_refused(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_magick: list[list[str]], path: str
) -> None:
    out = old_bundle(tmp_path)
    src = job(tmp_path)
    (tmp_path / "runs" / "secret.png").write_text("secret")
    (src / "link.png").symlink_to(tmp_path / "runs" / "secret.png")
    (src / "up").symlink_to(tmp_path / "runs", target_is_directory=True)
    monkeypatch.setattr(Sidecar, "controls", {"hillshade": types.SimpleNamespace(path=path)})
    with pytest.raises(ValueError, match="outside its root|must be relative"):
        bundle("--job", str(src), "--out", str(out))
    assert no_magick == []
    assert (out / "jobs.json").read_text() == "old"


@pytest.mark.parametrize("path", ["link.png[0]", "lin?.png"])
def test_a_name_magick_would_expand_is_not_followed(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_magick: list[list[str]], path: str
) -> None:
    # safe_join passes these, as no such file exists; magick given the name would open link.png.
    out = old_bundle(tmp_path)
    src = job(tmp_path)
    (tmp_path / "runs" / "secret.png").write_text("secret")
    (src / "link.png").symlink_to(tmp_path / "runs" / "secret.png")
    monkeypatch.setattr(Sidecar, "controls", {"hillshade": types.SimpleNamespace(path=path)})
    with pytest.raises(FileNotFoundError):
        bundle("--job", str(src), "--out", str(out))
    assert no_magick == []
    assert (out / "jobs.json").read_text() == "old"


def test_an_archive_outside_the_job_is_refused(bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    out = old_bundle(tmp_path)
    src = job(tmp_path)
    (tmp_path / "runs" / "secret").write_text("secret")
    archive = types.SimpleNamespace(path="../secret")
    monkeypatch.setattr(Sidecar, "tiles", types.SimpleNamespace(archive=archive))
    with pytest.raises(ValueError, match="outside its root|must be relative"):
        bundle("--job", str(src), "--archive", "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"


@pytest.mark.parametrize("kind", ["../../escaped", "/escaped"])
def test_a_control_whose_name_is_a_path_is_refused(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, no_magick: list[list[str]], kind: str
) -> None:
    monkeypatch.setattr(Sidecar, "controls", {kind: types.SimpleNamespace(path="hillshade.png")})
    with pytest.raises(ValueError, match="not a file name"):
        bundle("--job", str(job(tmp_path)), "--out", str(old_bundle(tmp_path)))
    assert no_magick == []


def test_converts_and_copies_what_is_inside_the_job(
    bundle, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[tuple[str, bytes]] = []
    monkeypatch.setattr(subprocess, "run", lambda cmd, *, stdin, **_: ran.append((cmd[1], stdin.read())))
    out = tmp_path / "public" / "atlas"
    src = job(tmp_path)
    (src / "controls").mkdir()
    (src / "controls" / "h.png").write_bytes(b"png")
    (src / "tiles").mkdir()
    (src / "tiles" / "a.pmtiles").write_text("tiles")
    monkeypatch.setattr(Sidecar, "controls", {"hillshade": types.SimpleNamespace(path="controls/h.png")})
    archive = types.SimpleNamespace(path="tiles/a.pmtiles")
    monkeypatch.setattr(Sidecar, "tiles", types.SimpleNamespace(archive=archive))
    bundle("--job", str(src), "--archive", "--out", str(out))
    # Piped in as a PNG, so magick neither reads the name nor picks a decoder (an SVG can load host files).
    assert ran == [("png:-", b"png")]
    assert (out / "j1" / "fantasy.pmtiles").read_text() == "tiles"


def test_a_labels_symlink_outside_the_job_is_refused(bundle, tmp_path: Path) -> None:
    # Audit pack-argus-studio-76b9f76ca4: labels.geojson skipped safe_join and followed symlinks.
    out = old_bundle(tmp_path)
    src = job(tmp_path)
    secret = tmp_path / "runs" / "secret.geojson"
    secret.write_text('{"secret": true}')
    (src / "labels.geojson").symlink_to(secret)
    with pytest.raises(ValueError, match="outside its root|outside"):
        bundle("--job", str(src), "--out", str(out))
    assert (out / "jobs.json").read_text() == "old"


def test_copies_labels_inside_the_job(bundle, tmp_path: Path) -> None:
    out = tmp_path / "public" / "atlas"
    src = job(tmp_path)
    (src / "labels.geojson").write_text('{"type": "FeatureCollection", "features": []}')
    bundle("--job", str(src), "--out", str(out))
    assert (out / "j1" / "labels.geojson").read_text() == '{"type": "FeatureCollection", "features": []}'
