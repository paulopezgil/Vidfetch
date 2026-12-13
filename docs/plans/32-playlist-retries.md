# 32 — Playlist item retries and duplicate assets (backend half)

Issue: #32. Type: `fix`. Branch: `fix/32-playlist-retries` from `dev`.

> "When downloading a playlist or a video, failed downloads should not be shown in the
> downloads tab in a list. Simply, the download of the playlist should continue and
> failed downloads should be retried (maximum of 5 times) but should definitely not be
> presented to the user. At most in the download status of the playlist."
>
> "Also when redownloading a playlist from youtube or a song, we should ensure that the
> user does not get duplicated assets (maybe this is a backend refactor)."

Scope: **backend only** — `backend/app/services/worker.py`,
`backend/app/services/jobs.py` and tests. The sibling issue branch
`fix/32-downloads-ui` owns `frontend/`; `db/templates/`, `db/migrations/` and
`.github/` are untouched.

## Bug A — retry failed playlist items, do not surface them

Today `_process_playlist` (`worker.py:447`) loops over the reconciled items once and
each item gets exactly one attempt:

- `_resolve_playlist_item` (`worker.py:1023`) → `assets.claim_asset` → download →
  `_mark_item_ready` (`worker.py:1112`) or `_mark_item_failed` (`worker.py:1179`).
- `_mark_item_failed` records a terminal `playlist_item` job through
  `jobs.record_playlist_item_job` (`jobs.py:163`), which is why a failure becomes its own
  row in the Downloads tab.
- A single transient `ytdlp.DownloadError` therefore ends the item for good.

### Approach

1. Extract the per-item body into one attempt: `_attempt_playlist_item(...)` returning a
   `_PlaylistItemOutcome` (`ready` / `failed` / `cancelled`) that carries the metadata it
   resolved (title, artist, album, source URL, asset id).
2. Extract the loop body into `_process_playlist_item(...)`, which retries the attempt up
   to `PLAYLIST_ITEM_MAX_ATTEMPTS = 5` and records the terminal item state exactly once:
   the last failure reason, or the ready asset.
3. Retry only transient failures: `ytdlp.DownloadError` and any unexpected exception from
   the resolution/claim/download path.
4. Never retry a permanent failure — the item has no source URL, is "not a video", or has
   no determinable canonical identity. Those raise `_PermanentItemError` and fail on the
   first attempt.
5. Never retry a cancellation: `DownloadCancelled`, or the cancel event set between
   attempts. The cancel path marks the item and the remaining items cancelled as today.
6. Back off between attempts with a short bounded, cancellable sleep
   (`_sleep_unless_cancelled`, granularity `poll_interval`), base
   `PLAYLIST_ITEM_RETRY_BACKOFF = 0.2 s`, doubling, capped at 1 s.
7. The playlist run keeps going: an exhausted item is one failure among M, appended once
   to `failures` so `_failure_summary` still reports "N of M items failed", and
   `playlist_items.error` keeps the last reason. The `playlist_item` job row is still
   recorded; hiding it from the list is the frontend's job (Bug B keeps this under review).

Retry counts stay per item: the *asset* row is the one from the first claim, so a retry
re-claims the same `(canonical_id, options_hash)` row instead of creating a second one.

## Bug B — no duplicated assets when re-downloading

Investigate before changing anything. Three hypotheses, each with a test:

1. **Selector hashing mismatch between a direct download and the same song inside a
   playlist.** The API hashes `options_hash(payload.format, payload.embed_subs,
   {"kind": payload.kind})` (`api/routes/downloads.py:94`); the playlist run hashes
   `options_hash(parse_intent(format_selector))` with `{"kind": "video"}`
   (`worker.py:530`). Test: for every supported format and both subtitle intents the two
   digests must be byte-identical. A unit test against the fakes proves it (they only
   depend on `options.py` / `ytdlp.parse_intent`).
2. **A re-run inserts a second `playlist_item` job or library row.** `replace_items`
   preserves `playlist_items.job_id` for an unchanged canonical id
   (`playlists.py:337`) and `record_playlist_item_job` updates that row when it is still a
   `playlist_item` job of the same user and playlist (`jobs.py:222-236`). Test: an
   integration test that runs the same playlist download twice and asserts one
   `media_assets` row and one library row per track.
3. **Equivalent selectors hash differently** (`mp3` vs `audio`; the frontend folds them in
   `frontend/src/lib/formats.ts:107`). `parse_intent` does not fold them, so the hashes
   differ. Test: assert the current relation, and report it rather than change the cache
   key — re-keying a live cache is an ADR-level decision, not a bug fix.

Rules of engagement: fix only what a failing test proves. A fix that needs a schema
migration, a `db/templates/` change or a cross-cutting asset-cache refactor is reported,
not improvised. If Bug B turns out to be a library-view or frontend problem, report it.

## Tests

- `backend/tests/v2/test_worker_playlists.py`: 5 attempts then a single failed item and a
  single `playlist_item` row; transient failures recover before the budget is spent;
  permanent failures (no source URL, not a video, no canonical id) fail on the first
  attempt; a cancelled item is never retried; the failure summary counts items, not
  attempts.
- `backend/tests/v2/test_worker_playlists.py` (Bug B hypothesis 1): direct-download digest
  equals the playlist item digest for the same intent.
- `backend/tests/integration/test_playlist_download_dedupe.py` (Bug B hypothesis 2),
  gated by `TEST_DATABASE_URL`: two consecutive playlist runs → one asset per track and
  one library row per track.
- `python3 -m pytest backend/tests -q`, `ruff check backend`.
- Mutation check: collapse the retry to one attempt and confirm the retry tests fail, then
  revert.

`TEST_DATABASE_URL` is unset in this environment and a throwaway PostgreSQL could not be
started, so the integration test is reported as **not run**, not as passing.
