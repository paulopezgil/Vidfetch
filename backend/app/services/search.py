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


class SearchDisabled(RuntimeError):
    """Search is switched off (or the configured provider is unknown)."""


_cache: dict[tuple[str, int], tuple[float, list[dict[str, Any]]]] = {}
_lock = threading.Lock()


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
    call instead of being remembered.
    """
    provider = (settings.youtube_search_provider or "").strip().lower()
    if provider != "ytdlp":
        # ``none`` and anything unrecognised both fail closed: a deployment
        # that meant to disable search must never accidentally enable it.
        raise SearchDisabled(f"Search provider {provider or 'unset'!r} is off.")

    count = clamp_limit(limit, settings)
    key = _cache_key(query, count)
    ttl = max(0, int(settings.search_cache_ttl_seconds))
    now = time.monotonic()

    with _lock:
        cached = _cache.get(key)
        if cached is not None:
            stored_at, items = cached
            if ttl > 0 and now - stored_at < ttl:
                return [dict(item) for item in items]
            _cache.pop(key, None)

    items = ytdlp.search_videos(query, settings, limit=count)

    if ttl > 0:
        with _lock:
            if len(_cache) >= MAX_CACHE_ENTRIES:
                # Bounded, not unbounded: drop the oldest entry (dicts keep
                # insertion order) rather than letting queries accumulate.
                oldest = next(iter(_cache), None)
                if oldest is not None:
                    _cache.pop(oldest, None)
            _cache[key] = (now, [dict(item) for item in items])
    return items
