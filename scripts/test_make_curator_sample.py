"""make_curator_sample.open_http refuses a URL urllib would open as a local file."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("make_curator_sample", Path(__file__).with_name("make_curator_sample.py"))
sample = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = sample
spec.loader.exec_module(sample)


def test_open_http_refuses_a_non_http_scheme() -> None:
    for url in ("file:///etc/passwd", "ftp://example.com/a", "http:///no-host", "data:text/plain,hi"):
        with pytest.raises(ValueError):
            sample.open_http(url, timeout=1)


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
        return Response()

    monkeypatch.setattr(sample._HTTP_ONLY, "open", fake_open)
    with sample.open_http("http://127.0.0.1:8102/archives/pd12m/items/abc", timeout=60) as resp:
        assert isinstance(resp, Response)
    assert seen == {"url": "http://127.0.0.1:8102/archives/pd12m/items/abc", "timeout": 60}
