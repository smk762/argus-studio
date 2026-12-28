"""Tests for scripts/make_curator_sample.py."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
import types
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("make_curator_sample", Path(__file__).with_name("make_curator_sample.py"))
sample = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = sample
spec.loader.exec_module(sample)


def test_the_manifest_claims_only_what_was_done(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    # Audit pack-argus-studio-33a55f1f98: it named a max_side that nothing applied. Pillow is not installed where
    # these run, so a stand-in decodes a frame larger than that and keeps its size, as the script does.
    class Image:
        size = (width, height) = (3000, 4000)

        def convert(self, _mode: str) -> Image:
            return self

        def tobytes(self) -> bytes:
            return b""

        def save(self, dest: Path, _format: str, **_: object) -> None:
            dest.write_bytes(b"jpeg")

    pil = types.ModuleType("PIL")
    pil.Image = types.SimpleNamespace(Image=Image, open=lambda _data: Image(), frombytes=lambda *_: Image())
    monkeypatch.setitem(sys.modules, "PIL", pil)
    tape = tmp_path / "cull/web/public/data-tape/images"
    tape.mkdir(parents=True)
    (tape / "t1.webp").write_bytes(b"webp")
    frame = sample.CullFrame("personA/A.jpg", "t1", hashlib.sha256(b"webp").hexdigest())
    monkeypatch.setattr(sample, "CULL_FRAMES", [frame])
    monkeypatch.setattr(sys, "argv", ["x", "--cull", str(tmp_path / "cull"), "--out", str(tmp_path / "out")])
    sample.main()
    manifest = json.loads((tmp_path / "out/manifest.json").read_text())
    assert manifest["frames"][0]["size"] == [3000, 4000]
    assert "max_side" not in manifest
