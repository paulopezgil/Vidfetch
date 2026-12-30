# Plan — YouTube search endpoint (#53)

Part of #46. Design: `46-youtube-search-ux.md`, research: `46-youtube-search-research.md`.
Frontend: #54.

## Scope

One endpoint the Home screen can call instead of pasting a URL.

- `GET /api/search?q=&limit=` → `{ query, items: [...] }`, approved users only.
- Source: **yt-dlp** (`ytsearchN:`), built server-side from the query, so no user
  URL ever reaches the SSRF validator and no extractor other than YouTube search
  can be reached.
- Item shape: `video_id`, `canonical_id`, `title`, `channel`,
  `duration_seconds`, `thumbnail_url`, `webpage_url`.
- Default 10 results, `limit` clamped to 1–25 (clamped, not rejected).
- 60 s in-memory cache per normalised query + limit, successes only, bounded to
  200 entries (there is no per-user rate cap, so the cache must not grow
  without bound).
- Provider switch `YOUTUBE_SEARCH_PROVIDER`: `ytdlp` (default) or `none`.
  `none` answers 404 `search_disabled` so the frontend hides the affordance and
  the app behaves exactly like today. Unknown values fail closed too: they are
  mapped to `none` with a startup warning (a typo must not brick the whole
  API at boot) and the service refuses any provider but `ytdlp`.
- Errors: empty/over-long query → 400 `invalid_query`; upstream failure →
  502 `search_failed` with a fixed message ("Could not search right now.").
  Raw extractor output never reaches the API answer; the redacted detail is
  logged server-side only. The frontend retries quietly, so no error text is
  user-facing copy.
- Concurrent requests for the same uncached query share one upstream fetch
  (per-key singleflight), so a stampede cannot bypass the cache.

## Out of scope

The Data API provider itself (the switch leaves room for it; it is a follow-up),
frontend, preview playback, paging, playlist/channel search, any per-user rate
cap (owner's decision: none).

## Files

- `backend/app/core/config.py`: `youtube_search_provider`,
  `search_result_limit`, `search_cache_ttl_seconds` + env parsing.
- `backend/app/services/ytdlp.py`: `search_videos()` (query validation, yt-dlp
  call, normalisation, reusing `_pick_thumbnail`/`_canonical`/`_clean_text`).
- `backend/app/services/search.py` (new): provider switch, limit clamping, TTL
  cache.
- `backend/app/models/schemas.py`: `SearchResultOut`, `SearchResultListOut`.
- `backend/app/api/routes/downloads.py`: the route (next to `/api/info`).
- `.env.example`: the three new variables.
- Tests: `backend/tests/v2/test_search.py` (service + cache) and
  `backend/tests/v2/test_search_api.py` (HTTP).

## Verification

`python3 -m pytest backend/tests -q`, `ruff check backend`, plus a mutation
check on the cache and the provider switch. A live `ytsearch` call was already
measured during research (5 results in 1.1 s); no live call in CI.
