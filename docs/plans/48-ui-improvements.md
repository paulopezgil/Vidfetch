# Plan — UI improvements (#48)

Two asks, one already shipped. Downloading a whole playlist or album for offline
use is the remaining work: today every song needs its own tap on its own offline
control.

## Scope

### Already done in #49 (verify, do not rebuild)

The first bullet — retry and delete on a failed download in the Downloads tab —
shipped with #49 (`fix(downloads): retry, delete and open failed downloads`).
This branch only checks it still holds and closes that half of the issue.

### New: one action that makes a whole collection available offline

1. **`OfflineAllButton`** (`frontend/src/components/OfflineAllButton.tsx`): a
   button that takes the ready assets of a collection and copies every one of
   them into the local media cache. It reuses `saveOfflineMedia`, so the work
   goes through the shared transfer queue (two at a time, visible in the
   transfers panel, cancellable there) instead of opening a second downloader.
   - Idle, nothing saved: "make available offline".
   - Idle, some saved: the same action with a `saved/total` tally.
   - Running: disabled, with a spinner and the live `saved/total`. The running
     state is read from the transfer queue, so leaving the page and coming back
     still shows the copies in flight.
   - Complete: a disabled "available offline" control, so the collection reads
     as done at a glance — but only when nothing in it is left undownloaded. A
     collection with undownloaded rows says how many are still missing instead
     of claiming the whole thing is offline.
   - A save that fails (offline, storage disabled) is reported with a toast
     that says how many items failed, never silently. A copy the user cancels
     from the transfers panel is reported as skipped, not as a failure, and a
     full disk stops the run rather than downloading bodies it cannot keep.
5. **`runOfflineBatch`** in `offline/batch.ts` does the fan-out: a bounded
   number of copies in flight, the skipped/failed distinction and the early
   abort, all without React.
2. **Where it appears** — the header of each collection view, next to its
   existing actions:
   - the imported playlist page (`PlaylistDetail`),
   - the curated playlist page (`UserPlaylistDetail`),
   - the album and artist drill-down in the library (`ArtistsAlbums`), which is
     the only place an album's songs are listed.
3. **`frontend/src/offline/batch.ts`**: the pure part, `offlineBatch(items,
   saved)`, which normalises the collection (drops items without an asset and
   duplicates) and reports `{ total, saved, pending }`. The React component is
   then a thin wrapper, and the counting rules are unit-testable without a DOM.
4. New strings in `ca`, `eu` and `ar`; `ca` stays the typed source of truth.

## Out of scope

- The other offline items of #44 (deterministic availability checks, moving the
  indicator out of the three-dot menu, per-collection availability badges).
- Downloading a collection to the device as files (the ZIP export already
  covers that on the server side).

## Tests

- `frontend/src/offline/batch.test.ts`: the plan drops duplicate assets, counts
  what is saved, still to copy and still undownloaded; the runner copies each
  target once, keeps the copies in flight bounded, counts a cancellation as
  skipped, stops on a full disk, and treats a throwing save as one failure.
- `frontend/src/components/OfflineAllButton.test.tsx`: the rendered states —
  action, partial tally, available-offline, still-missing — and that it stays
  out of the way when nothing is downloaded. The interactive path (a click
  starting the copies) is covered by the runner tests above: the frontend test
  setup is server-render only, with no DOM.
- `npm test`, `tsc` (`npm run build`), `python3 -m pytest backend/tests -q` and
  `ruff check backend` (the backend is untouched, but the suite must stay green).

## Migration and rollback

Frontend only: no API, schema or storage change. Rollback is reverting the
squash commit.
