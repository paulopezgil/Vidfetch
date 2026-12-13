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
8. **The attempt budget must bound item latency, not multiply a wait.** A `claim_asset`
   `wait` outcome means a *sibling job* holds the lease on the asset, and `_await_asset`
   blocks for the whole `wait_timeout` (up to `MAX_WAIT_SECONDS` / `job_lease_seconds`,
   300 s with the default lease). Treating that failure as transient made every retry
   re-enter the same wait on the same in-flight asset, so one item could hold a worker
   slot for ~5 × 300 s where the old single-attempt loop spent at most one timeout.
   **Choice: a wait failure is not retryable** (`retryable=False`), so an item waits once
   and a sibling that never readies fails the item on the first attempt with the existing
   "Timed out waiting for an existing download of this video." reason. Rejected
   alternative: keep the retry and give each item a wall-clock deadline — extra state for
   the same outcome, and it still re-enters a wait it cannot influence. This changes only
   the wait branch: `ytdlp` errors and unexpected exceptions remain transient and keep
   their 5 attempts.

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
  attempts; a `claim.wait` item waits for a sibling job and then links its ready asset;
  a sibling that never readies is claimed and waited for **once**; a cancel set *during*
  the backoff sleep stops the item promptly.
- `backend/tests/v2/test_downloads_api.py` (Bug B hypothesis 1): the stored hash of a
  direct download equals the hash the playlist worker derives from the same
  `format_selector`.
- `backend/tests/integration/test_playlist_download_dedupe.py` (Bug B hypothesis 2),
  gated by `TEST_DATABASE_URL`: two consecutive playlist runs → one asset per track and
  one library row per track; and an item that fails once then succeeds → exactly one
  `media_assets` row for its `(canonical_id, options_hash)`, re-claimed in place with
  `attempts = 2`.
- `python3 -m pytest backend/tests -q`, `ruff check backend`.
- Mutation check: three mutations, each reverted — make the sibling-asset wait retryable
  again; replace `_sleep_unless_cancelled` with a plain `asyncio.sleep`; claim a derived
  asset key on the retry.

## Outcome

Everything in Bug A is implemented. Bug B was investigated and **nothing was changed**:

1. **Hypothesis 1 — disproved.** The two digests are byte-identical: the API hashes the
   request (`payload.format`, `embed_subs`, `{"kind": "video"}`) and the playlist worker
   hashes `parse_intent(job["format_selector"])` with the same `{"kind": "video"}` extra,
   which round-trips through `encode_intent`. Pinned by the new API test and by
   `test_playlist_success_downloads_every_item_and_links_assets`.
2. **Hypothesis 2 — already handled.** `replace_items` keeps `playlist_items.job_id` for
   an unchanged canonical id (`playlists.py:337`) and `record_playlist_item_job` updates
   that row (`jobs.py:222-236`), so a re-run does not insert a second item job. The
   integration test asserts the whole run and **now runs** against the throwaway
   PostgreSQL 16 on `127.0.0.1:54322` (see Evidence).
3. **Hypothesis 3 — a real mismatch, not fixed.** `audio` and `mp3` are one music profile
   in the UI (`frontend/src/lib/formats.ts:107` folds them) but two different
   `options_hash` keys, so a legacy `audio` download and a new `mp3` download of the same
   song can create two assets. They are genuinely different outputs (untouched source
   stream vs. FFmpeg-extracted MP3 320), and re-keying a live shared cache invalidates
   existing rows, so this needs an ADR, not a drive-by change.

Residual duplication that is **not** an asset-cache bug, reported for a decision: the
library view (`library.py:36-38`) lists every ready job that has a ready asset, so the
same asset can appear once per job — one row for the `playlist_item` job and one for a
direct download of the same song. Keeping those job rows is Bug A's decision (the
frontend hides `playlist_item` rows). If the Library page must show an asset once, the fix
belongs in `library.py` (exclude `kind = 'playlist_item'` or group by `asset_id`), outside
the files this plan owns.


## Review round 1 — follow-up

The adversarial review passed the branch and raised one behavioural risk plus four
test/report gaps. All five are closed:

1. **Retry budget multiplied a wait** — fixed: a `claim.wait` failure is now
   non-retryable (Approach item 8), so one item waits at most one `wait_timeout`
   instead of up to five. Pinned by
   `test_waiting_for_a_sibling_asset_that_never_readies_is_not_retried`.
2. **The "retry re-claims the same asset row" unit assertion was fake-bound** — the
   assertion at `test_worker_playlists.py` could not fail because the fake caches one row
   per canonical id. The behaviour is now pinned where it is real:
   `test_a_retried_item_reuses_the_same_asset_row` in
   `backend/tests/integration/test_playlist_download_dedupe.py`, against
   `assets.claim_asset`'s SQL.
3. **Cancelling during the backoff sleep** — the old test set the event before the
   failing download returned, so a plain `asyncio.sleep` would have passed too. The new
   `test_cancel_during_the_retry_sleep_stops_the_item_promptly` arms the cancel from a
   timer that fires *inside* the sleep and bounds the elapsed time.
4. **The `claim.wait` branch had no test** — the fake now returns a wait outcome
   (`PlaylistAssets(waiting_canonicals=..., sibling_ready_after_polls=...)`), and
   `test_item_takes_the_ready_asset_when_another_job_is_fetching_it` covers
   "another job is fetching this asset → the item waits, then takes the ready asset".
   Both the wait-then-ready and the wait-timeout paths of `worker.py`'s wait branch are
   now exercised.
5. **The Outcome section had no evidence** — recorded in Evidence below, and
   `docs/IMPLEMENTATION_STATUS.md` no longer claims playlist-item retry job creation is
   outstanding.

## Evidence

Throwaway PostgreSQL 16 on `127.0.0.1:54322/vidfetch_test` with `db/migrations`
already applied (11 tables: `admin_audit_log`, `auth_sessions`, `download_jobs`,
`media_assets`, `playlist_items`, `playlists`, `profiles`, `user_playlist_shares`,
`user_playlist_tracks`, `user_playlists`, `user_tracks`).

```
$ env -u LD_LIBRARY_PATH python3 -m pytest backend/tests -q
939 passed, 71 skipped in 29.27s

$ env -u LD_LIBRARY_PATH TEST_DATABASE_URL=postgresql://test:test@127.0.0.1:54322/vidfetch_test python3 -m pytest backend/tests -q
1010 passed in 29.46s

$ env -u LD_LIBRARY_PATH .venv/bin/ruff check backend
All checks passed!
```

(`ruff` is not importable by the system `python3`, so the repo venv's binary is the
`ruff check backend` of `AGENTS.md`.)

Mutation checks, each applied, observed, and reverted (`git diff` clean afterwards):

```
# 1. sibling-asset wait retryable again: failed(message, retryable=False) -> failed(message)
$ env -u LD_LIBRARY_PATH python3 -m pytest backend/tests/v2/test_worker_playlists.py -q -k never_readies
E       assert 5 == 1
1 failed, 22 deselected in 8.14s

# 2. _sleep_unless_cancelled replaced by `await asyncio.sleep(seconds)`
$ env -u LD_LIBRARY_PATH python3 -m pytest backend/tests/v2/test_worker_playlists.py -q -k cancel_during_the_retry_sleep
E       assert 30.031888988996798 < 5.0
1 failed, 22 deselected in 30.76s

# 3. claim a derived canonical key (`-retry`) on the second attempt of an item
$ env -u LD_LIBRARY_PATH TEST_DATABASE_URL=postgresql://test:test@127.0.0.1:54322/vidfetch_test \
    python3 -m pytest backend/tests/integration/test_playlist_download_dedupe.py -q -k retried_item
E       AssertionError: assert 'failed' == 'ready'
1 failed, 2 deselected in 0.34s
```
