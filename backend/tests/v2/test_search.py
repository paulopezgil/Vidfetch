"""Tests for YouTube search: settings, yt-dlp normalisation, cache, provider."""
from __future__ import annotations

import logging
import threading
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


def test_search_settings_map_an_unknown_provider_to_none(tmp_path, caplog):
    """A typo must not brick the whole API: search fails closed, the app boots."""
    with caplog.at_level(logging.WARNING, logger="vidfetch.config"):
        settings = _settings(tmp_path, YOUTUBE_SEARCH_PROVIDER="ytdlp2")

    assert settings.youtube_search_provider == "none"
    assert "YOUTUBE_SEARCH_PROVIDER" in caplog.text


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


def test_a_url_shaped_query_still_targets_the_search_extractor(tmp_path, fake_ydl):
    """A query that looks like a URL must stay query data, never a target."""
    fake_ydl.entries = [_entry()]

    ytdlp.search_videos("https://evil.example/x?y=1:z", _settings(tmp_path))

    _, target = fake_ydl.calls[0]
    assert target.startswith("ytsearch")
    assert "evil.example" in target  # consumed as query text after the prefix


def test_the_target_resolves_to_the_youtube_search_extractor():
    """Offline dispatch check, mirroring yt-dlp's own extractor iteration.

    Pins the core security property — only the search extractor may claim a
    ``ytsearch`` target, so no user query can reach an arbitrary host — without
    network access. It intentionally depends on yt-dlp dispatch internals: if
    upstream ever lets another extractor claim the prefix, this test fails.
    """
    target = "ytsearch3:https://evil.example/x?y=1:z"
    with ytdlp.yt_dlp.YoutubeDL({"quiet": True}) as ydl:
        for ie in ydl._ies.values():  # noqa: SLF001 - mirrors yt-dlp dispatch
            if ie.suitable(target):
                assert ie.ie_key() == "YoutubeSearch"
                return
    pytest.fail("no extractor claimed the ytsearch target")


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
    # A message that matches no friendly phrase and carries secrets, URLs and
    # internal detail: none of it may reach the API answer.
    fake_ydl.error = ytdlp.yt_dlp.utils.DownloadError(
        "ERROR: unable to download API page: token=secret "
        "https://user:pass@host internal-msg (HTTP 429)"
    )

    with pytest.raises(ytdlp.DownloadError) as caught:
        ytdlp.search_videos("query", _settings(tmp_path))

    assert caught.value.code == "search_failed"
    assert caught.value.message == "Could not search right now."
    for fragment in ("secret", "user:pass", "internal-msg", "429", "host"):
        assert fragment not in caught.value.message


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


def test_a_hostile_over_long_query_is_rejected_before_any_work(tmp_path, monkeypatch):
    """A multi-megabyte `q` costs O(1): rejected before normalizing or fetching."""
    called = []
    monkeypatch.setattr(
        search.ytdlp, "search_videos", lambda *a, **k: called.append(a)
    )

    with pytest.raises(ytdlp.DownloadError) as caught:
        search.search("x" * (search.RAW_QUERY_MAX_CHARS + 1), _settings(tmp_path))

    assert caught.value.code == "invalid_query"
    assert called == []


def test_concurrent_identical_queries_share_one_fetch(tmp_path, monkeypatch):
    """Singleflight: a stampede on one uncached query reaches YouTube once."""
    calls: list[str] = []
    errors: list[Exception] = []
    calls_lock = threading.Lock()
    fetch_started = threading.Event()
    release_fetch = threading.Event()

    def fake(query, settings, *, limit=10):
        with calls_lock:
            calls.append(query)
        fetch_started.set()
        release_fetch.wait(timeout=10)
        return [{"video_id": "abc123", "title": "A song"}]

    monkeypatch.setattr(search.ytdlp, "search_videos", fake)
    settings = _settings(tmp_path)
    results: list[list[dict]] = []

    def run():
        try:
            results.append(search.search("daft punk", settings))
        except Exception as exc:  # noqa: BLE001 - surfaced via the errors list
            errors.append(exc)

    threads = [threading.Thread(target=run) for _ in range(8)]
    for thread in threads:
        thread.start()
    assert fetch_started.wait(timeout=10)
    # Let every thread pile up on the same key while the fetch is blocked.
    time.sleep(0.3)
    release_fetch.set()
    for thread in threads:
        thread.join(timeout=10)

    assert errors == []
    assert len(results) == 8
    assert len(calls) == 1


def test_a_failed_fetch_does_not_leave_waiters_blocked(tmp_path, monkeypatch):
    """Waiters must wake and retry themselves when the leader's fetch fails."""
    calls: list[str] = []
    calls_lock = threading.Lock()
    release_fetch = threading.Event()

    def fake(query, settings, *, limit=10):
        with calls_lock:
            calls.append(query)
            attempt = len(calls)
        if attempt == 1:
            release_fetch.wait(timeout=10)
            raise ytdlp.DownloadError("nope", code="search_failed")
        return [{"video_id": "abc123", "title": "A song"}]

    monkeypatch.setattr(search.ytdlp, "search_videos", fake)
    settings = _settings(tmp_path)
    outcomes: list[str] = []
    outcomes_lock = threading.Lock()

    def run():
        try:
            search.search("daft punk", settings)
            with outcomes_lock:
                outcomes.append("ok")
        except ytdlp.DownloadError:
            with outcomes_lock:
                outcomes.append("failed")

    first = threading.Thread(target=run)
    second = threading.Thread(target=run)
    first.start()
    time.sleep(0.2)  # let the first thread become the leader and block
    second.start()
    time.sleep(0.2)  # let the second thread pile up as a waiter
    release_fetch.set()
    first.join(timeout=10)
    second.join(timeout=10)

    assert sorted(outcomes) == ["failed", "ok"]
    assert len(calls) == 2
