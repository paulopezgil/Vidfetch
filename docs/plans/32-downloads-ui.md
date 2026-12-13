# Plan — issue #32 (frontend half): Downloads UI fixes

Scope: **frontend only**. Another Builder owns `backend/`,
`backend/app/services/worker.py` and `jobs.py` in `fix/32-playlist-retries`.
This plan touches `frontend/src/**`, `docs/plans/**` only. No backend, no `db/`,
no `docker-compose*.yml`, no `.github/`.

Branch: `fix/32-downloads-ui` (already cut from `origin/dev`).

## Bug 1 — default download format must be MP3

Today `InfoPreview.tsx` initialises state *and* re-applies it in the reset
effect with `resolveFormat(audioOnly, "normal")`, so the format menu opens on the
"Normal · 720p" video level. Downloading music therefore needs a manual trip to
the menu before every download.

Fix:

- `frontend/src/lib/formats.ts`: add an explicit default —
  `DEFAULT_FORMAT: DownloadFormat = "mp3"` plus
  `defaultFormat(audioOnly: boolean): DownloadFormat` = `resolveFormat(audioOnly, DEFAULT_FORMAT)`.
- `frontend/src/components/InfoPreview.tsx`: use `defaultFormat(audioOnly)` for
  the initial `useState` and in the `[info, audioOnly]` reset effect.
- `resolveFormat` keeps its existing rule: an audio-only source always submits
  `mp3` whatever the menu held.

Test: `frontend/src/lib/formats.test.ts` asserts `defaultFormat(false) === "mp3"`
and `defaultFormat(true) === "mp3"` — it fails if the default goes back to
`"normal"`.

## Bug 2 — an audio job must not be called a video

With the music profile, `JobCard.tsx` still renders `job.videoOf` /
`job.videoIndex` / `job.itemProgressAria` ("Vídeo 3 de 12") and the playlist
count noun (`info.videoCountOne` / `info.videoCountMany`).

Fix:

- New pure helper in `frontend/src/lib/jobs.ts`:
  - `isAudioJob(job)` → `isAudioFormat(formatFromSelector(job.format_selector))`;
  - `jobItemNoun(job)` → `"song" | "video"`, the noun the card should use.
- `JobCard.tsx` picks `job.songOf` / `job.songIndex` / `job.songProgressAria`
  and `info.songCountOne` / `info.songCountMany` for audio jobs and keeps the
  existing video keys otherwise. The `playlistItemPrefix` copy already says
  "from the playlist" and carries no noun, so it is untouched.
- New keys in all three locales (`ca`, `eu`, `ar`); `ca` is the source of truth
  for `MessageKey`, so the other two fail the build if a key is missing.
- Nothing that genuinely means a video is renamed: video-quality jobs keep the
  video wording, and the source preview's own "N videos" count still describes
  the source playlist.

Test: `frontend/src/lib/jobs.test.ts` covers `isAudioJob` / `jobItemNoun` for
`mp3`, the legacy `audio` selector, a stored `720p`, `height<=720` and a raw
`bestaudio` selector.

## Bug 3 — starting a download must close the preview

`Dashboard.handleDownload` creates the job but leaves `info`, `submittedUrl` and
`infoError` in place, so the user keeps looking at the resolved media instead of
an empty URL input.

Fix: after a successful `createJob`, clear `info`, `infoError` and
`submittedUrl`. A failed create keeps the preview so the user can retry.

## Bug 4 — per-song child jobs must not be listed in the Downloads tab

`Dashboard` renders `finishedJobs` twice (failed section and "recently
finished"), both including `playlist_item` jobs: three failed songs show three
failed rows, and a finished playlist is listed next to its own 40 songs. The
playlist job already carries the state, the progress and the error.

Fix:

- New exported pure helper `downloadListSections(finishedJobs, now)` in
  `frontend/src/lib/jobs.ts`: drops `kind === "playlist_item"`, returns
  `{ failed, recent }` where `failed` is every `failed` job and `recent` is the
  `ready` jobs from the last 10 minutes, newest first, capped at 3.
- `Dashboard.tsx` consumes it for both sections.
- **No filtering inside `DownloadsProvider`**: `Library.tsx` needs the full
  `jobs` list for its ready-signature and `PlaylistDetail.tsx` uses
  `activeJobs`.

Test: `frontend/src/lib/jobs.test.ts` — `playlist_item` excluded from both
lists, failed vs ready split, recent window, cap at 3.

## Commits

1. `docs(plan): downloads ui fixes (#32)`
2. `fix(downloads): default the format menu to the music profile (#32)`
3. `fix(downloads): call audio jobs songs, not videos (#32)`
4. `fix(downloads): close the preview once a download starts (#32)`
5. `fix(downloads): keep per-song child jobs out of the downloads tab (#32)`

## Verification

- `cd frontend && npm test` (vitest; new files colocated next to the helpers).
- `cd frontend && npm run build` (`tsc && vite build`).
- Mutation check: break each helper/default, confirm the specific test fails,
  revert.
