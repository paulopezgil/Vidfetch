"""Tests for YouTube search: settings, yt-dlp normalisation, cache, provider."""
from __future__ import annotations

import time

import pytest

from backend.app.core.config import ConfigError
from backend.app.services import search, ytdlp
from backend.tests.v2.fakes import make_settings


def _settings(tmp_path, **overrides):
    return make_settings(tmp_path, **overrides)


# ---------------------------------------------------------------------------
# settings
# ---------------------------------------------------------------------------


def test_search_settings_defaults(tmp_path):
    settings = _settings(tmp_path)

    assert settings.youtube_search_provider == "ytdlp"
    assert settings.search_result_limit == 10
    assert settings.search_cache_ttl_seconds == 60


def test_search_settings_read_from_env(tmp_path):
    settings = _settings(
        tmp_path,
        YOUTUBE_SEARCH_PROVIDER="NONE",
        SEARCH_RESULT_LIMIT="20",
        SEARCH_CACHE_TTL_SECONDS="0",
    )

    assert settings.youtube_search_provider == "none"
    assert settings.search_result_limit == 20
    assert settings.search_cache_ttl_seconds == 0


def test_search_settings_reject_an_unknown_provider(tmp_path):
    with pytest.raises(ConfigError):
        _settings(tmp_path, YOUTUBE_SEARCH_PROVIDER="api")


def test_search_settings_reject_a_zero_result_limit(tmp_path):
    with pytest.raises(ConfigError):
        _settings(tmp_path, SEARCH_RESULT_LIMIT="0")


# ---------------------------------------------------------------------------
# yt-dlp normalisation
# ---------------------------------------------------------------------------


class FakeYDL:
    """Capture the options and the target, and answer with canned entries."""

    calls: list[tuple[dict, str]] = []
    entries: list[dict] = []
    error: Exception | None = None

    def __init__(self, opts):
        self.opts = opts

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def extract_info(self, url, download=True):
        FakeYDL.calls.append((self.opts, url))
        if FakeYDL.error is not None:
            raise FakeYDL.error
        return {"entries": list(FakeYDL.entries)}


@pytest.fixture
def fake_ydl(monkeypatch):
    FakeYDL.calls = []
    FakeYDL.entries = []
    FakeYDL.error = None
    monkeypatch.setattr(ytdlp.yt_dlp, "YoutubeDL", FakeYDL)
    return FakeYDL


def _entry(**overrides):
    entry = {
        "id": "abc123",
        "title": "  A   song ",
        "uploader": "A channel",
        "duration": 322,
        "webpage_url": "https://www.youtube.com/watch?v=abc123",
        "thumbnails": [
            {"url": "https://i.ytimg.com/small.jpg", "width": 320},
            {"url": "https://i.ytimg.com/big.jpg", "width": 1280},
        ],
        "extractor_key": "Youtube",
    }
    entry.update(overrides)
    return entry


def test_search_builds_the_target_server_side(tmp_path, fake_ydl):
    fake_ydl.entries = [_entry()]

    results = ytdlp.search_videos("daft   punk", _settings(tmp_path), limit=3)

    opts, target = fake_ydl.calls[0]
    assert target == "ytsearch3:daft punk"
    assert opts["playlistend"] == 3
    assert opts["skip_download"] is True
    assert opts["extract_flat"] == "in_playlist"
    assert len(results) == 1


def test_search_normalises_each_result(tmp_path, fake_ydl):
    fake_ydl.entries = [_entry()]

    (result,) = ytdlp.search_videos("query", _settings(tmp_path))

    assert result == {
        "video_id": "abc123",
        "canonical_id": "youtube:abc123",
        "title": "A song",
        "channel": "A channel",
        "duration_seconds": 322,
        # The small/medium thumbnail is preferred over the largest.
        "thumbnail_url": "https://i.ytimg.com/small.jpg",
        "webpage_url": "https://www.youtube.com/watch?v=abc123",
    }


def test_search_degrades_per_field_instead_of_failing(tmp_path, fake_ydl):
    fake_ydl.entries = [
        _entry(title=None, uploader=None, duration=None, thumbnails=[], webpage_url=None, url=""),
        {"title": "no id at all"},
        "not a dict",
    ]

    results = ytdlp.search_videos("query", _settings(tmp_path))

    assert len(results) == 1
    assert results[0]["title"] == ""
    assert results[0]["channel"] == ""
    assert results[0]["duration_seconds"] is None
    assert results[0]["thumbnail_url"] is None
    assert results[0]["webpage_url"] == ""


def test_search_clamps_the_limit(tmp_path, fake_ydl):
    fake_ydl.entries = [_entry(id=f"id{i}") for i in range(40)]

    results = ytdlp.search_videos("query", _settings(tmp_path), limit=999)

    assert fake_ydl.calls[0][1].startswith("ytsearch25:")
    assert len(results) == 25


def test_search_rejects_an_empty_query(tmp_path, fake_ydl):
    with pytest.raises(ytdlp.DownloadError) as caught:
        ytdlp.search_videos("   ", _settings(tmp_path))

    assert caught.value.code == "invalid_query"
    assert fake_ydl.calls == []


def test_search_rejects_an_over_long_query(tmp_path, fake_ydl):
    with pytest.raises(ytdlp.DownloadError) as caught:
        ytdlp.search_videos("x" * 201, _settings(tmp_path))

    assert caught.value.code == "invalid_query"
    assert fake_ydl.calls == []


def test_search_maps_extractor_errors_without_leaking_them(tmp_path, fake_ydl):
    fake_ydl.error = ytdlp.yt_dlp.utils.DownloadError("HTTP Error 429: Too Many Requests")

    with pytest.raises(ytdlp.DownloadError) as caught:
        ytdlp.search_videos("query", _settings(tmp_path))

    assert caught.value.code == "search_failed"
    assert "429" in caught.value.message


def test_search_hides_unexpected_errors(tmp_path, fake_ydl):
    fake_ydl.error = RuntimeError("secret internals https://user:pass@host")


    with pytest.raises(ytdlp.DownloadError) as caught:
        ytdlp.search_videos("query", _settings(tmp_path))

    assert caught.value.code == "search_failed"
    assert "secret internals" not in caught.value.message


# ---------------------------------------------------------------------------
# provider switch, clamping and cache
# ---------------------------------------------------------------------------


@pytest.fixture(autouse=True)
def empty_cache():
    search.clear_cache()
    yield
    search.clear_cache()


def test_provider_none_fails_closed(tmp_path, monkeypatch):
    called = []
    monkeypatch.setattr(
        search.ytdlp, "search_videos", lambda *a, **k: called.append(a)
    )

    with pytest.raises(search.SearchDisabled):
        search.search("query", _settings(tmp_path, YOUTUBE_SEARCH_PROVIDER="none"))

    assert called == []


def test_unknown_provider_fails_closed(tmp_path):
    settings = _settings(tmp_path)
    settings.youtube_search_provider = "api"  # not implemented in this build

    with pytest.raises(search.SearchDisabled):
        search.search("query", settings)


def test_clamp_limit_uses_the_settings_default(tmp_path):
    settings = _settings(tmp_path, SEARCH_RESULT_LIMIT="7")

    assert search.clamp_limit(None, settings) == 7
    assert search.clamp_limit(0, settings) == 1
    assert search.clamp_limit(999, settings) == 25
    assert search.clamp_limit(5, settings) == 5


def test_normalize_query_collapses_whitespace_and_case():
    assert search.normalize_query("  Daft   Punk ") == "Daft Punk"
    assert search._cache_key("Daft Punk", 10) == search._cache_key("daft  punk", 10)


def test_the_same_query_is_served_from_cache(tmp_path, monkeypatch):
    calls = []

    def fake(query, settings, *, limit=10):
        calls.append((query, limit))
        return [{"video_id": "abc123", "title": "A song"}]

    monkeypatch.setattr(search.ytdlp, "search_videos", fake)
    settings = _settings(tmp_path)

    first = search.search("Daft Punk", settings)
    second = search.search("  daft   punk ", settings)

    assert len(calls) == 1
    assert first == second
    # Callers get copies, so mutating a result cannot poison the cache.
    first[0]["title"] = "mutated"
    assert search.search("daft punk", settings)[0]["title"] == "A song"


def test_a_different_limit_is_a_different_cache_entry(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(
        search.ytdlp,
        "search_videos",
        lambda query, settings, *, limit=10: calls.append(limit) or [],
    )
    settings = _settings(tmp_path)

    search.search("query", settings, limit=10)
    search.search("query", settings, limit=5)

    assert calls == [10, 5]


def test_a_zero_ttl_disables_the_cache(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(
        search.ytdlp,
        "search_videos",
        lambda query, settings, *, limit=10: calls.append(1) or [],
    )
    settings = _settings(tmp_path, SEARCH_CACHE_TTL_SECONDS="0")

    search.search("query", settings)
    search.search("query", settings)

    assert len(calls) == 2


def test_an_expired_entry_is_fetched_again(tmp_path, monkeypatch):
    calls = []
    monkeypatch.setattr(
        search.ytdlp,
        "search_videos",
        lambda query, settings, *, limit=10: calls.append(1) or [],
    )
    settings = _settings(tmp_path, SEARCH_CACHE_TTL_SECONDS="60")

    search.search("query", settings)
    # Move the clock past the TTL rather than sleeping.
    real_monotonic = time.monotonic
    monkeypatch.setattr(search.time, "monotonic", lambda: real_monotonic() + 61)
    search.search("query", settings)

    assert len(calls) == 2


def test_failures_are_not_cached(tmp_path, monkeypatch):
    calls = []

    def fake(query, settings, *, limit=10):
        calls.append(1)
        raise ytdlp.DownloadError("nope", code="search_failed")

    monkeypatch.setattr(search.ytdlp, "search_videos", fake)
    settings = _settings(tmp_path)

    for _ in range(2):
        with pytest.raises(ytdlp.DownloadError):
            search.search("query", settings)

    assert len(calls) == 2


def test_the_cache_is_bounded(tmp_path, monkeypatch):
    monkeypatch.setattr(
        search.ytdlp,
        "search_videos",
        lambda query, settings, *, limit=10: [{"video_id": query}],
    )
    settings = _settings(tmp_path)

    for index in range(search.MAX_CACHE_ENTRIES + 50):
        search.search(f"query {index}", settings)

    assert len(search._cache) <= search.MAX_CACHE_ENTRIES
