"""YouTube search: provider switch, limit clamping and a small TTL cache.

The route stays thin; everything that decides *whether* and *how often* a
search may hit YouTube lives here so it can be tested without HTTP.

There is deliberately no per-user rate cap (the owner decided against one).
What protects YouTube instead is the cache: the same query is answered from
memory for ``search_cache_ttl_seconds``, and the cache is bounded so an
unlimited number of distinct queries cannot grow it forever.
"""
from __future__ import annotations

import threading
import time
from typing import Any

from ..core.config import Settings
from . import ytdlp

MAX_LIMIT = 25
MIN_LIMIT = 1
MAX_CACHE_ENTRIES = 200
# Raw queries longer than this are rejected before any normalization or
# cache-key work, so a multi-megabyte `q` cannot burn CPU per request.
RAW_QUERY_MAX_CHARS = 1000


class SearchDisabled(RuntimeError):
    """Search is switched off (or the configured provider is unknown)."""


_cache: dict[tuple[str, int], tuple[float, list[dict[str, Any]]]] = {}
_lock = threading.Lock()
# Per-key in-flight fetches: concurrent requests for the same uncached query
# wait for the first one instead of each launching a yt-dlp subprocess. The
# cache is the only upstream protection (there is no per-user rate cap), so a
# stampede on one popular query would bypass it entirely.
_inflight: dict[tuple[str, int], threading.Event] = {}


def clamp_limit(limit: int | None, settings: Settings) -> int:
    """Clamp the requested limit into 1..25, defaulting to the settings value."""
    raw = settings.search_result_limit if limit is None else limit
    try:
        value = int(raw)
    except (TypeError, ValueError):
        value = 10
    return max(MIN_LIMIT, min(MAX_LIMIT, value))


def normalize_query(query: str) -> str:
    """Collapse whitespace so equivalent queries share one cache entry."""
    return " ".join((query or "").split())


def _cache_key(query: str, limit: int) -> tuple[str, int]:
    return (normalize_query(query).casefold(), limit)


def clear_cache() -> None:
    """Drop every cached search. Used by tests and by the admin tooling."""
    with _lock:
        _cache.clear()


def search(
    query: str, settings: Settings, *, limit: int | None = None
) -> list[dict[str, Any]]:
    """Return normalised results, serving repeats from the cache.

    Raises :class:`SearchDisabled` when the provider is ``none`` or unknown,
    and :class:`ytdlp.DownloadError` for a bad query or an upstream failure.
    Only successes are cached, so a transient failure is retried by the next
    call instead of being remembered. Concurrent requests for the same uncached
    query share one upstream fetch (singleflight).
    """
    provider = (settings.youtube_search_provider or "").strip().lower()
    if provider != "ytdlp":
        # ``none`` and anything unrecognised both fail closed: a deployment
        # that meant to disable search must never accidentally enable it.
        raise SearchDisabled(f"Search provider {provider or 'unset'!r} is off.")

    if len(query or "") > RAW_QUERY_MAX_CHARS:
        # Rejected before normalization and cache-key work: the cost of a
        # hostile multi-megabyte query must be O(1), not O(n).
        raise ytdlp.DownloadError(
            "The search query is too long.", code="invalid_query"
        )

    count = clamp_limit(limit, settings)
    key = _cache_key(query, count)
    try:
        ttl = max(0, int(settings.search_cache_ttl_seconds))
    except (TypeError, ValueError):
        ttl = 0

    while True:
        with _lock:
            cached = _cache.get(key)
            if cached is not None:
                stored_at, items = cached
                if ttl > 0 and time.monotonic() - stored_at < ttl:
                    return [dict(item) for item in items]
                _cache.pop(key, None)
            event = _inflight.get(key)
            if event is None:
                event = threading.Event()
                _inflight[key] = event
                leader = True
            else:
                leader = False

        if not leader:
            # Someone else is fetching this exact query: wait for it, then
            # loop around to serve the result from the cache it leaves behind.
            # If the fetch failed, one of the waiters becomes the next leader.
            event.wait()
            continue

        try:
            items = ytdlp.search_videos(query, settings, limit=count)
            if ttl > 0:
                with _lock:
                    if len(_cache) >= MAX_CACHE_ENTRIES:
                        # Bounded, not unbounded: drop the oldest entry (dicts
                        # keep insertion order) rather than letting queries
                        # accumulate.
                        oldest = next(iter(_cache), None)
                        if oldest is not None:
                            _cache.pop(oldest, None)
                    # The timestamp is taken at store time, so a slow fetch
                    # cannot store an already-expired entry.
                    _cache[key] = (
                        time.monotonic(),
                        [dict(item) for item in items],
                    )
            return items
        finally:
            with _lock:
                _inflight.pop(key, None)
            # Wake the waiters even when the fetch raised, so a failure never
            # leaves them blocked forever.
            event.set()
