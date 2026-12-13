# 11 — Keep playing through a locked screen (gapless advance + Media Session)

Issue: #11. Type: `feat`. Branch: `feat/11-background-playback` from `dev`.

> "When the app is playing a playlist or an album with the screen locked on the phone,
> the songs do not play when the previous one finishes, like spotify or other apps do."

## Problem

Two independent causes, both in `frontend/src/player/PlayerProvider.tsx`:

1. **The next source is resolved only after the track ends.** The `ended` listener
   (`:617`) calls `endedRef.current()`, which is `advance(true)` (`:563`). `advance`
   calls `loadSource()` (`:246`), which first awaits `getOfflineMediaBlob(asset_id)`
   (IndexedDB) and then `getMediaToken(asset_id)` — a `POST /api/media/{id}/token` —
   before it can assign `media.src`. With the phone locked the page is suspended, so
   that request does not complete and playback stops at the track boundary.
2. **The app never registers a Media Session.** There is no `navigator.mediaSession`
   use anywhere in `frontend/src`, so the OS does not classify the page as ongoing
   media playback: no lock-screen controls, and nothing asking the platform to keep
   the page alive while audio plays.

Supporting facts:

- The provider owns exactly one audio element (`getAudio`, `:183`) and one video
  element (`getVideo`, `:195`). Events are filtered with
  `event.currentTarget !== mediaRef.current`, so an element that is not active is
  harmless.
- `resetMedia()` (`:233`) pauses *every* known element, removes its `src` and calls
  `load()`. Called at the top of every `loadSource`, it would destroy a prefetch.
- Media token TTL is 900 s (`backend/app/core/config.py:25` and `:170`,
  `.env.example:47`). A prefetched URL outlives a song but not a long video, so the
  lookahead needs an expiry guard.

## Approach

Resolve the next track's source **while the current one is still playing**, into an
idle second audio element, and make the `ended` transition a synchronous element
swap. Then tell the OS what is playing so it keeps the page alive and shows controls.

### 1. `frontend/src/player/lookahead.ts` (new, pure)

No React, no DOM globals. Everything gets its dependencies injected so it can be
unit-tested in Node.

```ts
export function nextIndex(order: number[], currentIndex: number): number | null;
export function resolveSource(
  track: Track,
  deps: {
    getOfflineMediaBlob: (assetId: string) => Promise<Blob | null>;
    getMediaToken: (assetId: string) => Promise<MediaToken>;
  },
): Promise<{ url: string; expiresAt: number; artworkUrl: string | null; isBlob: boolean }>;
export function tokenExpiry(token: MediaToken): number;
export function isExpired(expiresAt: number, now?: number): boolean;
export function shouldPrefetch(remainingSeconds: number): boolean;
```

- `nextIndex` walks the play order the same way `advance` does and returns `null` at
  the end of the queue or when `currentIndex` is absent from `order` (the provider
  rebuilds a stale order, exactly as `orderPosition` does today).
- `resolveSource` is the source half of today's `loadSource`: offline blob first (no
  token request in that case), signed token otherwise. `artworkUrl` is resolved
  through `resolveApiUrl` (`frontend/src/lib/api.ts`) so a relative `/api/...` cover
  never becomes an invalid Media Session artwork URL.
- `tokenExpiry` / `isExpired` move out of the provider unchanged, so they become
  testable.
- `shouldPrefetch(remainingSeconds)` -> `true` when the number is finite and
  `remainingSeconds <= 60`. Non-finite (unknown duration) -> `false`; the prefetch
  then happens on `loadedmetadata` instead.

### 2. Double-buffered prefetch in the provider

- Create a third element, `spareAudio`, in the same effect that creates the audio and
  video elements, and register the **same** listeners on it. All three go into the
  cleanup path. `setVolume` applies to the spare too.
- `prefetchRef` holds `{ index, track, url, expiresAt, blobUrl }` and a
  `prefetchIdRef` generation counter; a resolution whose generation is stale is
  discarded (same pattern as `loadIdRef`).
- `prefetchNext()`: compute `nextIndex`, return early when it is `null`, when the
  next item is a video (`mediaKindFor(next) !== "audio"`), or when the existing
  prefetch already covers that index with an unexpired URL. Otherwise resolve with
  `resolveSource`, assign to the spare (`src`, `load()`), store the ref. Errors are
  swallowed — a failed prefetch just means the slow path runs.
- Trigger: from the existing `onTimeUpdate` handler,
  `if (shouldPrefetch(duration - currentTime)) prefetchNext()`.
  `prefetchNext` is idempotent per index, so running it on every `timeupdate` costs
  nothing.
- Invalidate (clear the ref, revoke its blob URL) on: `applyQueue`, `setShuffleMode`,
  `next`, `previous`, `playTrack`, `close`, and when `isExpired(prefetch.expiresAt)`.
- `resetMedia()` must not touch the spare: it resets the active element only. A new
  helper `detach(element)` does pause + `removeAttribute("src")` + `load()` for one
  element; `resetMedia` uses it on the active element and on the video element only.

### 3. Synchronous swap in `advance`

New fast path at the top of `advance`, before the existing `loadSource` call:

```
if (autoplay && prefetchRef.current?.index === nextIndex && !isExpired(expiresAt)) {
  swap(prefetch)   // no await, no network
}
```

`swap` does, in order: take the prefetched element, make the previously active audio
element the new spare (`detach` it), point `mediaRef` at the prefetched element,
`setCurrent` / artwork / duration / position for the track, `setPlaying(true)`, then
`attemptPlay(next)` synchronously. `blobUrlRef` becomes the prefetched blob URL when
the prefetch used an offline copy.

Every other case keeps today's behaviour: no prefetch, expired prefetch, video next,
or the swap's `play()` rejects -> `void loadSource(track, autoplay)` exactly as now.
An `error` event on the swapped element also falls back to `loadSource`.

### 4. `frontend/src/player/mediaSession.ts` (new)

```ts
export function syncMediaSession(state: {
  track: Track | null; artworkUrl: string | null; playing: boolean;
  position: number; duration: number;
}): void;
export function bindMediaSessionActions(handlers: {
  play(): void; pause(): void; previous(): void; next(): void; seek(seconds: number): void;
}): () => void;
```

- `syncMediaSession` guards on `"mediaSession" in navigator`, sets `metadata`
  (`MediaMetadata` with title / artist / album / artwork), `playbackState`, and
  `setPositionState` — each call in its own `try/catch`, because Safari throws when
  `position > duration` or `duration` is `NaN`.
- `bindMediaSessionActions` registers `play`, `pause`, `previoustrack`, `nexttrack`,
  `seekto`, `seekbackward`, `seekforward` (each in a `try/catch`: unsupported actions
  throw on older Safari) and returns a cleanup that nulls them.
- The provider calls `syncMediaSession` in an effect on `current`, `isPlaying`,
  `artworkUrl` and on a position tick, and binds the actions once.

## Test-first order for the Builder

1. **Vitest wiring (red).** Add `vitest` to `frontend/package.json` devDependencies and
   `"test": "vitest run"`. Regenerate `frontend/package-lock.json` with `npm install`.
   Add `frontend/vitest.config.ts`:
   ```ts
   import { defineConfig } from "vitest/config";
   export default defineConfig({
     test: { environment: "node", include: ["src/**/*.test.ts"] },
   });
   ```
   Separate from `vite.config.ts` on purpose: the Vite config imports `node:fs` and
   installs the precache plugin, which a unit run must not execute. Node environment
   only — the modules under test are pure and React/DOM testing is not in scope.
   `tsconfig.json` includes `src`, so `tsc` (the first half of `npm run build`) also
   type-checks the test files: tests must be clean under `strict` +
   `noUnusedLocals` + `noUnusedParameters`, and must import `describe`/`it`/`expect`
   explicitly from `vitest` (no globals).
2. **`lookahead.test.ts` (red).** Written against the signatures above, failing:
   - `nextIndex` follows the order, respects shuffle, returns `null` at the end.
   - `nextIndex` returns `null` when the order does not contain the current index.
   - `resolveSource` returns the offline blob and **never calls `getMediaToken`**.
   - `resolveSource` falls back to the token and reports its `expiresAt`.
   - `resolveSource` resolves relative artwork through the API base.
   - `tokenExpiry` / `isExpired` at the 5 s refresh margin.
   - `shouldPrefetch` at 61 s / 60 s / 30 s / `NaN`.
3. **Implement `lookahead.ts` (green).** No provider edits yet.
4. **Provider integration:** spare element + listeners, `prefetchNext`, invalidation,
   `advance` fast path, `detach`/`resetMedia`. Keep the old path as the fallback.
5. **`mediaSession.ts`** + wiring.
6. **CI and the local check:** add a unit-test step to the `frontend` job in
   `.github/workflows/ci.yml` (`npm test`, after `npm ci`) and rename the job to
   `Frontend build and tests`; add `npm test` to the frontend block of
   `scripts/check_v2.sh` before `npm run build`.
7. **Mutation checks** — each one must be seen failing, then reverted:
   - make `shouldPrefetch` always return `false` -> the threshold tests fail;
   - drop the `isExpired` guard in the swap path -> the expiry test fails;
   - return `currentIndex + 1` instead of walking `order` -> the shuffle test fails;
   - remove the `getOfflineMediaBlob` short-circuit -> the "no token request" test
     fails.
8. **Full local pass:** `cd frontend && npm test && npm run build`, and
   `./scripts/check_v2.sh` (backend suite untouched by this change).

## Out of scope

- Gapless transitions into a **video** item: the prefetch is audio->audio only, because
  a second buffering video element is not worth the memory. `advance` keeps the
  existing path there.
- `#8` (resume a download, play a partial asset) — separate plan.
- Any backend change. This PR is `frontend/`, `scripts/check_v2.sh`,
  `.github/workflows/ci.yml` and this plan.
- Offline-library work: the prefetch reuses `getOfflineMediaBlob` as-is.

## Risks

| Risk | Mitigation |
| --- | --- |
| Autoplay policy rejects the swap's `play()` | falls back to `loadSource`, which is today's behaviour |
| Double buffering uses more memory / data | one extra audio buffer only; video is never prefetched |
| One extra token request per track | TTL is 900 s; the request only happens if the prefetch is still valid |
| A prefetch outliving an expired token | `isExpired` check at swap time, 5 s margin |
| iOS suspending the page anyway | Media Session is the platform signal for background audio; the remaining risk is verified on a device (below) |
| `setPositionState` throwing on Safari | every call wrapped; playback never depends on it |

## Manual check the reviewer must run

On an iPhone (Safari, installed PWA and a plain tab) and on Android Chrome: play a
playlist of >=3 songs, lock the screen, and confirm (a) each song starts when the
previous ends, (b) the lock screen shows title, artist and artwork, (c) the play /
pause / next / previous buttons on the lock screen drive the app, (d) skipping from
the lock screen still prefetches the following song.

> Extended by #40 (`docs/plans/40-screen-off-playback.md`): the same run must also lock
> the screen for **more than five minutes across a track boundary** and confirm the audio
> and the lock-screen clock agree, that the bar matches the audio after unlocking, and
> that the play button alone recovers a track whose element was left unusable. The
> clock-over-silence and paused-at-0:00 symptoms this plan shipped with are that fix's
> checklist items 1-4.

## Proof (paste the real output in the PR)

```
cd frontend && npm test
cd frontend && npm run build
./scripts/check_v2.sh
git diff --stat
```

Plus the four mutation checks, each with the failing test name and the restored
passing run.
