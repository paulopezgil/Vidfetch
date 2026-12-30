# Plan — Failed downloads rework (#49)

A failed download is currently a dead end: it is listed in the Downloads tab with
no way to delete it or try it again, a partially failed playlist cannot be opened
from there, and a first transient failure reaches the user as a permanent one.

## Scope

### Backend

1. **Automatic first retry (single tracks).** A `video` job whose first attempt
   fails with a transient error is re-queued once by the worker instead of being
   marked `failed`, so the user only learns about a failure once the retries are
   exhausted. Re-queueing reuses the row (`status = 'queued'`, `attempts + 1`,
   progress and error cleared), so the Downloads tab sees the job continue
   rather than fail. Permanent failures (not a single video, no stable identity)
   are still reported at once.
2. **`POST /api/downloads/{job_id}/retry`.** Re-queues one of the caller's
   `failed` or `cancelled` jobs — `video` or `playlist` — through the same
   dispatcher as a fresh download. Resets the row in place (`status = 'queued'`,
   attempts, progress, bytes, error, timestamps, `asset_id`), so the job keeps
   its identity, its title and its place in history. Another user's job is a 404.
   Any other status is a 409 `job_not_retryable`.
3. **`DELETE /api/downloads/{job_id}`.** Removes one of the caller's `failed` or
   `cancelled` jobs, plus the per-item `playlist_item` rows of a playlist job.
   Shared media is never touched: the cache belongs to every user. Other
   statuses are refused with 409 `job_not_removable`, so a ready job (a library
   entry) is never silently discarded from here.
4. **Per-playlist item counts.** `DownloadJobOut` gains `ready_item_count` and
   `failed_item_count`, computed for a `playlist` job from its `playlist_items`
   rows, so the Downloads tab can show "7/12" without fetching every playlist.
   Both default to `0`, so every other read path is unchanged.

### Frontend

5. **Failed download cards** (single track and playlist) get a retry action and
   a delete action, wired through `DownloadsProvider` (`retryJob`, `deleteJob`).
6. **Playlist rows in the Downloads tab** show the item tally as a chip — green
   when every item is ready, amber for a partial run — and expand in place to
   the playlist's items with a per-item retry, using the existing
   `GET /api/playlists/{id}` payload. The playlist title links to the playlist
   page, which is what "opened in the downloads tab" means for a playlist.
   Cancelled downloads join the failed ones in that section (it is the only
   place that can retry or delete them), so the section reads "failed or
   cancelled".
7. New strings in `ca`, `eu` and `ar` (the three catalogs; `ca` is the typed
   source of truth).

## Out of scope

- Bulk "make this playlist available offline" and the album equivalents: #48.
- Per-item retry of a *running* playlist job, and the library/dedupe questions
  of #39.

## Tests

- `backend/tests/v2/test_jobs.py`: requeue, retry and delete service functions
  (status guard, ownership scope, child rows of a playlist).
- `backend/tests/v2/test_downloads_api.py`: the two new endpoints, their
  authorization, their status guards and their error codes.
- `backend/tests/v2/test_worker.py`: a transient first failure re-queues the job
  once; a permanent failure does not; the second failure is terminal.
- `backend/tests/integration/test_schema_contract.py`: probes for the new
  projections and statements, so PostgreSQL plans them before production.
- `frontend/src/components/JobCard.test.tsx` and a new
  `frontend/src/components/PlaylistJobItems.test.tsx`: retry/delete on a failed
  card, the tally chip for a complete vs partial playlist, and the item rows
  with their per-item retry.
- `npm run build` (tsc) plus `npm test`, `python3 -m pytest backend/tests -q`
  and `ruff check backend` for the whole change.

## Migration and rollback

No schema change: every column the endpoints use already exists. The frontend
falls back to "0 items" if an older backend omits the new fields, so the two
deploy independently. Rollback is reverting the squash commit.
