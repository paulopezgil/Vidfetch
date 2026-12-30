# Research — searching YouTube instead of pasting a URL (#46)

Issue #46 asks whether the Downloads tab can drop the paste mechanism and let the
user search YouTube, showing results as if they were songs (cover on the left,
title + artist on the right, duration, a play button for a preview without
downloading, and the current detail card when a result is clicked). "Important:
first research if this is possible at all otherwise close the issue."

**Short answer: yes, it is possible — but not with the YouTube Data API alone,
and the "play it without downloading" part is what decides the shape.** The
search half can be done two ways; the playback half has exactly one acceptable
route, and it behaves differently from a downloaded song.

## 1. The three mechanisms

| | YouTube Data API v3 | yt-dlp search (`ytsearchN:`) | YouTube IFrame player |
|---|---|---|---|
| What it gives | official search metadata | scraped search metadata | playback of a video id |
| Credentials | Google Cloud project + API key | none (already a dependency) | none; the embedding page sends a `Referer` |
| Quota | `search.list` moved to its own bucket on 1 Jun 2026: **1 unit per call, 100 calls/day** for a new project (it used to cost 100 of the 10 000 daily units). `videos.list` stays in the general pool | none, but YouTube throttles the IP (429 / bot checks) — the download pipeline already meets this | none |
| Duration / thumbnails | `contentDetails.duration` needs a second `videos.list` call (1 unit, up to 50 ids); thumbnails included | included in the search result (`duration`, `thumbnails`) | n/a |
| Stream URLs | forbidden: the API never exposes them | the downloader extracts them (that is what the app already does) | forbidden to extract; the player plays it |
| Policy | caching capped at 30 days, attribution required, quota shared by the whole instance | same posture as the app's existing downloads (unofficial scraping) | allowed, and the only sanctioned way to play YouTube without downloading |
| Failure mode | quota exhausted at 100 searches/day for every user together | IP-level rate limiting that clears | videos that disallow embedding (error 101/150) cannot be previewed |

## 2. What each part of the issue can actually get

- **Search results as a list** (portrait cover, title + artist, duration): both
  search mechanisms deliver this. `ytsearch` returns title, channel, duration and
  a thumbnail in one call; the Data API needs a second call for durations.
- **Click → the current full detail**: trivially yes in either case: the existing
  `POST /api/info` already resolves a YouTube URL to exactly the card the app
  shows after a paste.
- **Play without downloading**: only the IFrame player. It cannot be done through
  the Data API at all, and extracting a stream URL for in-app playback is the
  same thing the app does for downloads — but here it would be playback of media
  the user never asked to keep. With the embed, three limits are visible to the
  user: videos whose owner disallows embedding cannot be previewed, the phone
  stops the preview when the screen locks or the app goes to the background, and
  there is no lock-screen metadata or offline playback. In other words: a preview
  is not a download, and the UI must say so.

### Measured on this machine (2026-12-30)

`yt-dlp 2026.08.19`, `extract_info("ytsearch5:…")` with `extract_flat` and no
API key: **5 results in 1.1 s**, each with everything the issue asks the list to
show — id, title, channel, duration, thumbnails and the watch URL:

```
{'id': 'FGBhQbmPwH8', 'title': 'Daft Punk - One More Time (Official Vide',
 'channel': 'Daft Punk', 'duration': 322, 'thumb': True,
 'url': 'https://www.youtube.com/watch?v=FGBhQbmPwH8', 'ie_key': 'Youtube'}
```

That URL then feeds the endpoint the app already has (`POST /api/info`), which
is what produces the detail card the issue wants on click. So the search half of
#46 is not a research question: it is a small endpoint plus a list.

## 3. Recommendation

1. **Search through yt-dlp**, behind a new backend endpoint. No key, no daily
   quota shared by every user, and the same metadata pipeline as `/api/info`.
   Keep the Data API as an **opt-in provider** for deployments that prefer the
   official route or need to survive YouTube's scraping defences.
2. **Preview through the IFrame player**, per result, clearly labelled as a
   preview. Do not build a "play in our own player" path: it would be a worse
   copy of the download flow.
3. **Keep paste-a-URL.** The search box replaces the empty state, not the input:
   the app still accepts any yt-dlp-supported URL.

## 4. Architecture

### Backend

- `backend/app/services/ytdlp.py`: `search_videos(query, settings)` returning
  normalised entries (`canonical_id`, `video_id`, `title`, `channel`,
  `duration_seconds`, `thumbnail_url`, `webpage_url`). The URL is built
  server-side from the query (`ytsearch{limit}:{query}`), so SSRF validation does
  not apply to user input; the query is length-capped and stripped.
- `GET /api/search?q=…&limit=…` (in `downloads.py` next to `/api/info`, or its
  own `search.py` router): approved users only, `limit` clamped to 1–25,
  `SearchResultListOut { items: [...] }`.
- Throttling and caching: a per-user token bucket (e.g. 20 searches / 5 min,
  in-process, like the worker's own state) plus a 60 s cache keyed by the
  normalised query, so a typing user does not hammer YouTube. A rate-limited
  upstream maps to `429` with a retry hint, and the UI falls back to paste.
- Settings: `YOUTUBE_SEARCH_PROVIDER=none|ytdlp|api` (default `ytdlp`),
  `YOUTUBE_API_KEY` (only for `api`), `SEARCH_RESULT_LIMIT=10`.
- Tests: a service test with a fake yt-dlp (result shape, query escaping, limit
  cap), API tests for auth/approval, validation, the 429 mapping and the
  `none` provider answering 404; an integration test is unnecessary (no SQL).

### Frontend

- `frontend/src/components/SearchResults.tsx`: the list under the URL input —
  `Thumbnail` (16:9) on the left, title over channel on the right, duration
  right-aligned, and a play icon button. Rows are plain buttons (no nested
  interactive elements) with the whole row opening the detail.
- `frontend/src/components/YouTubePreviewDialog.tsx`: the IFrame embed with
  `origin` and `enablejsapi`, pausing the shared player while it is open, and a
  message when the embed refuses the video.
- `Dashboard`: the empty state becomes the search box + results; a click calls
  the existing `getInfo` and shows the current `InfoPreview`, exactly as a paste
  does today.
- i18n in `ca`, `eu`, `ar`; the preview carries one line of copy that explains
  what it is ("preview in YouTube's player; it stops when the screen locks").

## 5. Effort, in order

1. Backend search endpoint + provider switch + tests — roughly half a day.
2. Search box and result list in the Dashboard — roughly half a day.
3. Preview dialog and its interaction with the shared player — half a day, plus
   manual checks on a phone (screen lock, rotation, RTL).
4. Data API provider, if wanted — half a day (key config, quota errors, caching).

## 6. Risks and open questions

- **Scraping fragility.** `ytsearch` can be throttled. The feature must degrade
  to the paste flow with an explicit message, never to an empty list.
- **Quota if the Data API becomes the default.** 100 searches per day for the
  whole instance is small; that is why the recommendation is yt-dlp-first.
- **Mobile preview behaviour.** Background audio stops; the issue's "play them
  before downloading" works, but not like a song.
- **Thumbnails.** Hotlinking `i.ytimg.com` is simplest and adds no storage; it
  does send the user's IP to Google, which the download path already does. Worth
  a decision, not a blocker.
- **Decided:** see `46-youtube-search-ux.md` §11 — yt-dlp as the source, one smart
  field, the preview in v1 playing immediately, hotlinked thumbnails, a single
  column, 10 results, the query in the URL, no per-user cap, and **one late error message for
  search** (five quiet retries over ~30 s, then a single calm "could not fetch songs" line).

## 7. What would close the issue instead

If "play it from YouTube without downloading" must behave like a normal song —
lock screen, offline, background — then the answer is no: only a download gives
that, and no official API offers it.
