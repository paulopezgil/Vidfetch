# Home search UI and preview (#54)

Implements the user-facing half of #46 on top of the `GET /api/search`
endpoint from #53. The design and copy deck live in `46-youtube-search-ux.md`;
this plan records how the frontend maps to it.

## What the user sees

- The Home field is one smart field: a link opens the link (existing info and
  download flow), anything else searches YouTube. The submit button's icon and
  label follow the current text (`search` vs `arrow_forward`); there is no mode
  switch.
- Results appear under the field after a 500 ms debounce: thumbnail, title,
  channel, duration, a play button (YouTube preview dialog) and an
  "already downloading" chip when an active job fetches the same video.
- Tapping a result opens the normal info-and-download flow for its URL; a
  "back to results" button returns to the search (served from the server
  cache).
- While results are on screen the platforms section and the empty state step
  aside; active downloads stay visible.
- The query is mirrored into `/?q=…` (replace, not push) and restored from it
  on load, so a search can be shared or reloaded.

## Quiet retries

`frontend/src/lib/search.ts` holds the pure policy: five attempts with pauses
of 2/4/8/15 s (~30 s). Failures are invisible while attempts remain — only
skeletons or the previous results show. After the last failure one calm
message (`search.gaveUp`) with a retry button appears. No red banner, no modal.
A run that becomes stale (the user kept typing, unmount) stops at its next
checkpoint and never reports.

## Preview dialog

`YouTubePreviewDialog` uses the YouTube IFrame API (loaded once) with
autoplay; opening it pauses our own player and closing never auto-resumes.
Any player error or API load failure shows `search.previewBlocked` plus the
"open on YouTube" link — never a black rectangle. Focus trap, Escape and focus
restoration match the other dialogs.

## State machine

`searchReducer` (pure, unit-tested): `idle → loading → results | empty |
gaveUp`. Every action but `started`/`reset` carries its query; actions for an
older query are ignored, so a slow answer cannot overwrite a newer search.
Previous results stay visible while a new query loads.

## Files

- `frontend/src/lib/search.ts` (new): input kind, normalization, reducer,
  retry runner, video-id extraction, job matching.
- `frontend/src/lib/useYouTubeSearch.ts` (new): debounce, stale-run invalidation,
  wiring of the runner to the reducer, `retry`/`submit`.
- `frontend/src/lib/api.ts`, `frontend/src/types/v2.ts`: `searchVideos`,
  `SearchResult(List)`.
- `frontend/src/components/SearchResults.tsx` (new): rows, skeletons,
  no-results, gave-up message, live region announcing the count once per
  finished search.
- `frontend/src/components/YouTubePreviewDialog.tsx` (new).
- `frontend/src/components/UrlInput.tsx`: smart submit (link vs search).
- `frontend/src/pages/Dashboard.tsx`: wiring, `?q=` sync, back-to-results,
  platforms/empty-state step-aside.
- `frontend/src/i18n/locales/{ca,eu,ar}.ts`: the copy deck from
  `46-youtube-search-ux.md` §7 plus `search.untitled`, `search.loading`,
  `search.retry`.

## Verification

- `npx vitest run`: pure-logic tests (reducer transitions incl. stale-action
  ignore, gave-up threshold, retry runner with fake sleep/shouldStop, URL id
  extraction, job matching), hook tests with `react-test-renderer` + fake
  timers (debounce, submit dedup, the same-query-edit restart, stale-run
  silence, gave-up + retry, unmount mid-retry, link input), and SSR markup
  tests for `SearchResults` and `UrlInput`.
- `npx tsc --noEmit` and `npm run build` clean.
- Mutation checks: removing the stale-action guard, the gave-up threshold, the
  playlist-item exclusion or the same-query-edit fix each fails its specific
  test; reverted after.
- Adversarial review round 1 findings (stuck-loading race on same-query edits,
  dialog mount-node crash on the blocked path, rejected API loader cached
  forever, ungated video-id hosts, unannounced failures, disabled submit
  during retries, unvalidated preview URLs, back/forward `?q=` sync, dead
  i18n keys) are all fixed and pinned by the tests above.

## Out of scope

Paging/sorting/filters, playlist/channel search, playback in our own player,
per-user rate caps (owner's decision), the Data API provider (follow-up).
