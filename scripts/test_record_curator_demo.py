"""record_curator_demo.py keeps the demo bundle consistent (audit pack-argus-studio-623a93c538).

The thumbnails are staged and swapped in only once all of them arrived, so a
run that fails partway leaves the committed thumbs/ untouched.
"""

from __future__ import annotations

import contextlib
import importlib.util
import io
import json
import struct
import urllib.request
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("record_curator_demo", Path(__file__).with_name("record_curator_demo.py"))
rec = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rec)


def webp(w: int, h: int) -> bytes:
    """A minimal VP8 header webp_size can read."""
    return b"RIFF" + b"\0" * 4 + b"WEBP" + b"VP8 " + b"\0" * 10 + struct.pack("<HH", w, h)


def summary(*rels: str) -> dict:
    return {"scan_id": "s1", "results": [{"rel_path": r} for r in rels]}


def old_bundle(out: Path) -> Path:
    old = out / "thumbs" / "old.webp"
    old.parent.mkdir(parents=True)
    old.write_bytes(b"old")
    return old


def test_failed_fetch_leaves_the_old_thumbs(tmp_path: Path) -> None:
    old = old_bundle(tmp_path)

    def fetch(rel: str) -> bytes:
        if rel == "b.jpg":
            raise OSError("thumb request timed out")
        return webp(10, 20)

    with pytest.raises(OSError):
        rec.record_thumbs(summary("a.jpg", "b.jpg"), tmp_path, fetch)
    assert old.read_bytes() == b"old"
    assert sorted(p.name for p in (tmp_path / "thumbs").iterdir()) == ["old.webp"]
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]  # no staging left behind


def test_collision_leaves_the_old_thumbs(tmp_path: Path) -> None:
    old = old_bundle(tmp_path)
    with pytest.raises(SystemExit):
        rec.record_thumbs(summary("a/foo.jpg", "a/foo.png"), tmp_path, lambda rel: webp(1, 1))
    assert old.exists()


def test_names_that_differ_only_in_case_collide(tmp_path: Path) -> None:
    """On a case-insensitive filesystem a/Foo.webp and a/foo.webp are one file: refused like an exact collision."""
    with pytest.raises(SystemExit, match="collision"):
        rec.record_thumbs(summary("a/Foo.jpg", "a/foo.png"), tmp_path, lambda rel: webp(1, 1))



def test_canonically_equivalent_names_collide(tmp_path: Path) -> None:
    """APFS treats NFC café and NFD café as one file: refused like a case collision (audit pack-argus-studio-74a151b507)."""
    nfc, nfd = "a/caf\u00e9.jpg", "a/cafe\u0301.png"
    with pytest.raises(SystemExit, match="collision"):
        rec.record_thumbs(summary(nfc, nfd), tmp_path, lambda rel: webp(1, 1))

def test_success_replaces_the_thumbs(tmp_path: Path) -> None:
    old_bundle(tmp_path)
    dims = rec.record_thumbs(summary("a.jpg", "sub/b.jpg"), tmp_path, lambda rel: webp(10, 20))
    assert dims == {"a.jpg": (10, 20), "sub/b.jpg": (10, 20)}
    assert sorted(str(p.relative_to(tmp_path / "thumbs")) for p in (tmp_path / "thumbs").rglob("*.webp")) == ["a.webp", "sub/b.webp"]
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]


# Audit pack-argus-studio-a521955191: the swap never leaves no thumbs/, or half of one.
def test_failed_install_puts_the_old_thumbs_back(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    old = old_bundle(tmp_path)
    real_rename = Path.rename

    def rename(self: Path, target):
        if self.name.startswith(".thumbs-") and not self.name.startswith(".thumbs-old-"):
            raise OSError("interrupted installing the new set")
        return real_rename(self, target)

    monkeypatch.setattr(Path, "rename", rename)
    with pytest.raises(OSError):
        rec.record_thumbs(summary("a.jpg"), tmp_path, lambda rel: webp(1, 1))
    assert old.read_bytes() == b"old"
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]


# Audit pack-argus-studio-6090c91b6f: a kill between the two renames leaves no thumbs/; the next run puts it back.
def test_next_run_restores_the_old_thumbs_after_a_kill(tmp_path: Path) -> None:
    old_bundle(tmp_path)
    (tmp_path / "thumbs").rename(tmp_path / ".thumbs-old-abc")  # killed here: old set aside, new set never renamed in
    (tmp_path / ".thumbs-xyz").mkdir()  # its half-fetched staging dir
    rec.recover_thumbs(tmp_path)
    assert (tmp_path / "thumbs" / "old.webp").read_bytes() == b"old"
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]


def test_next_run_after_a_kill_fails_with_the_old_thumbs_in_place(tmp_path: Path) -> None:
    old_bundle(tmp_path)
    (tmp_path / "thumbs").rename(tmp_path / ".thumbs-old-abc")

    def fetch(rel: str) -> bytes:
        raise OSError("curator down")

    with pytest.raises(OSError):
        rec.record_thumbs(summary("a.jpg"), tmp_path, fetch)
    assert (tmp_path / "thumbs" / "old.webp").read_bytes() == b"old"
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]


def test_leftovers_go_when_the_thumbs_are_in_place(tmp_path: Path) -> None:
    old_bundle(tmp_path)
    (tmp_path / ".thumbs-old-abc").mkdir()  # killed after the swap, before the old set was deleted
    rec.recover_thumbs(tmp_path)
    assert (tmp_path / "thumbs" / "old.webp").read_bytes() == b"old"
    assert [p.name for p in tmp_path.iterdir()] == ["thumbs"]


def test_failed_cleanup_keeps_the_new_thumbs(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    old_bundle(tmp_path)
    real_rmtree = rec.shutil.rmtree

    def rmtree(path, ignore_errors=False, **kw):
        if Path(path).name.startswith(".thumbs-old-"):
            if not ignore_errors:
                raise OSError("a file held open")
            return None
        return real_rmtree(path, ignore_errors=ignore_errors, **kw)

    monkeypatch.setattr(rec.shutil, "rmtree", rmtree)
    rec.record_thumbs(summary("a.jpg"), tmp_path, lambda rel: webp(1, 1))
    assert sorted(p.name for p in (tmp_path / "thumbs").iterdir()) == ["a.webp"]


def test_open_http_refuses_a_non_http_scheme() -> None:
    for url in ("file:///etc/passwd", "ftp://example.com/a", "http:///no-host"):
        with pytest.raises(ValueError):
            rec.open_http(url, timeout=1)


def test_open_http_sends_an_http_url_to_the_opener(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: dict[str, object] = {}

    class Response:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

    def fake_open(request, timeout):
        seen["url"] = request.full_url
        seen["timeout"] = timeout
        seen["data"] = request.data
        return Response()

    monkeypatch.setattr(rec._HTTP_ONLY, "open", fake_open)
    with rec.open_http("https://127.0.0.1:8101/health", timeout=30) as resp:
        assert isinstance(resp, Response)
    assert seen == {"url": "https://127.0.0.1:8101/health", "timeout": 30, "data": None}


def test_scan_headers_send_the_token_only_when_set() -> None:
    assert rec.scan_headers(None) == {"Content-Type": "application/json"}
    assert rec.scan_headers("") == {"Content-Type": "application/json"}
    assert rec.scan_headers("t0k")["Authorization"] == "Bearer t0k"


@pytest.mark.parametrize(("token", "sent"), [("t0k", "Bearer t0k"), ("", None), (None, None)])
def test_a_thumbnail_is_fetched_with_the_token_when_one_is_set(monkeypatch: pytest.MonkeyPatch, token: str | None, sent: str | None) -> None:
    requests: list[urllib.request.Request] = []

    def fake_open(request: urllib.request.Request, timeout: float) -> io.BytesIO:
        requests.append(request)
        return io.BytesIO(b"webp")

    monkeypatch.setattr(rec._HTTP_ONLY, "open", fake_open)
    assert rec.fetch_thumb("http://127.0.0.1:8101", "s1", "set/a.jpg", token) == b"webp"
    (request,) = requests
    assert request.full_url == "http://127.0.0.1:8101/thumb?path=set%2Fa.jpg&scan_id=s1"  # no token in the URL
    assert request.get_header("Authorization") == sent
    followed = urllib.request.HTTPRedirectHandler().redirect_request(request, None, 302, "Found", {}, "http://other.example/")
    assert followed.get_header("Authorization") is None


def test_sse_events_reads_each_frame() -> None:
    lines = [b"event: progress\n", b'data: {"done": 1}\n', b"\n", b"event: complete\n", b'data: {"scan_id": "s1"}\n', b"\n"]
    assert list(rec.sse_events(lines)) == [("progress", '{"done": 1}'), ("complete", '{"scan_id": "s1"}')]


def test_wait_for_scan_reads_the_summary_once_the_scan_finishes(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = iter(
        [{"active": {"scan_id": "s1"}}, {"active": {"scan_id": "s1"}}, {"active": None, "scans": []}, {"scan_id": "s1", "results": []}]
    )
    urls: list[str] = []

    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        urls.append(url)
        yield io.BytesIO(json.dumps(next(answers)).encode())

    monkeypatch.setattr(rec, "open_http", fake_open)
    assert rec.wait_for_scan("http://c", sleep=lambda _s: None) == {"scan_id": "s1", "results": []}
    assert urls[-1] == "http://c/scan/s1"


def test_wait_for_scan_gives_up_when_no_scan_is_running(monkeypatch: pytest.MonkeyPatch) -> None:
    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        yield io.BytesIO(b'{"active": null, "scans": []}')

    monkeypatch.setattr(rec, "open_http", fake_open)
    with pytest.raises(SystemExit, match="no scan"):
        rec.wait_for_scan("http://c", sleep=lambda _s: None)


def test_wait_for_scan_waits_through_startup_grace_before_giving_up(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = iter(
        [
            {"active": None, "scans": []},
            {"active": None, "scans": []},
            {"active": {"scan_id": "s1"}},
            {"active": None, "scans": []},
            {"scan_id": "s1", "results": []},
        ]
    )
    urls: list[str] = []

    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        urls.append(url)
        yield io.BytesIO(json.dumps(next(answers)).encode())

    monkeypatch.setattr(rec, "open_http", fake_open)
    assert rec.wait_for_scan("http://c", sleep=lambda _s: None) == {"scan_id": "s1", "results": []}
    assert urls[-1] == "http://c/scan/s1"


def test_wait_for_scan_uses_known_scan_id_when_already_finished(monkeypatch: pytest.MonkeyPatch) -> None:
    answers = iter([{"active": None, "scans": []}, {"scan_id": "s1", "results": [{"rel_path": "a.jpg"}]}])
    urls: list[str] = []

    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        urls.append(url)
        yield io.BytesIO(json.dumps(next(answers)).encode())

    monkeypatch.setattr(rec, "open_http", fake_open)
    assert rec.wait_for_scan("http://c", sleep=lambda _s: None, scan_id="s1") == {
        "scan_id": "s1",
        "results": [{"rel_path": "a.jpg"}],
    }
    assert urls == ["http://c/scans", "http://c/scan/s1"]


def test_run_scan_passes_scan_id_from_progress_to_wait_for_scan(monkeypatch: pytest.MonkeyPatch) -> None:
    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        yield io.BytesIO(b'event: progress\ndata: {"done": 1, "scan_id": "s1"}\n\n')

    waited: list[tuple[str, float, str | None]] = []

    def fake_wait(base: str, *, poll_s: float = 15.0, scan_id: str | None = None, **_kw: object) -> dict:
        waited.append((base, poll_s, scan_id))
        return {"scan_id": "s1", "results": []}

    monkeypatch.setattr(rec, "open_http", fake_open)
    monkeypatch.setattr(rec, "wait_for_scan", fake_wait)
    assert rec.run_scan("http://c", b"{}", {}, poll_s=1.5) == {"scan_id": "s1", "results": []}
    assert waited == [("http://c", 1.5, "s1")]


def test_run_scan_waits_when_the_stream_closes_cleanly(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    """A stream that ends without complete, error or cancelled waits for the scan (audit pack-argus-studio-da1e58c268)."""
    scans = iter([b'{"active": {"scan_id": "s1"}}', b'{"active": null}'])

    @contextlib.contextmanager
    def fake_open(url: str, timeout: float, **_: object):
        if url.endswith("/scan/folder/stream"):
            yield io.BytesIO(b'event: progress\ndata: {"done": 1}\n\n')
        elif url.endswith("/scans"):
            yield io.BytesIO(next(scans))
        elif url.endswith("/scan/s1"):
            yield io.BytesIO(b'{"scan_id": "s1", "results": []}')
        else:
            raise AssertionError(url)

    monkeypatch.setattr(rec, "open_http", fake_open)
    assert rec.run_scan("http://c", b"{}", {}, poll_s=0) == {"scan_id": "s1", "results": []}
    assert "waiting for the scan" in capsys.readouterr().out


def test_a_passing_frame_without_every_verdict_is_refused() -> None:
    policies = [rec.SCAN_OPTIONS["guard"]["policy"], *rec.SCAN_OPTIONS["guard"]["variants"]]
    full = {name: {"safe": True} for name in policies}
    partial = {name: v for name, v in full.items() if name != "adult-cautious"}
    summary = {
        "results": [
            {"rel_path": "ok.jpg", "guard_variants": full},
            {"rel_path": "rejects/blurry.jpg", "reject_reason": "blur", "guard_variants": None},
            {"rel_path": "spy.jpg", "guard_variants": partial},
        ]
    }
    assert rec.missing_verdicts(summary) == ["spy.jpg: adult-cautious"]
