# 40 — Repair playback after a locked screen

Issue: #40. Type: `fix`. Branch: `fix/40-screen-off-playback` from `dev`.

> With the phone's screen off, when one song ends and the next starts, the lock screen's
> clock advances but nothing plays. Reopening the app shows that song paused at 0:00, and
> only "stop, then play" recovers.

Scope: `frontend/src/player/**` plus this plan and the manual checklist below. No backend,
no `db/`, no dependencies, no `.github/`. Two sibling branches are in flight elsewhere in
`frontend/src/{lib,components,pages}` and `backend/`, so every edit stays inside
`frontend/src/player/`.

## Verified diagnosis

Every claim of the issue was re-read in the code on this branch. The confirmed shape of
the defect is: **the player publishes ("playing", next track, position 0) as a decision
and never checks the element that is supposed to be audible.**

- **Optimistic swap.** `swapTrack` publishes the new track, `position = 0` and
  `playing = true` (`PlayerProvider.tsx:499-504`) *before* asking the incoming element to
  play (`:507`). `syncMediaSession` then republishes that state verbatim
  (`PlayerProvider.tsx:751-759` → `mediaSession.ts:80-99`), so the OS extrapolates a
  clock at rate 1 while the element may be silent. Nothing ever compares the published
  state with `paused`, `readyState` or `error`.
- **`play()` rejections are dropped.** `attemptPlay` (`PlayerProvider.tsx:107-114`) only
  forwards a rejection to the one caller that passes a handler (the swap, `:507`). The
  four other call sites (`:386`, `:407`, `:624`, `:668`) pass nothing, so a rejection is
  swallowed and the UI keeps whatever it already published.
- **The fallback ends in a dead button.** `loadSource` calls `resetMedia()`
  (`:320-330`, `mediaRef = null` and the `src` removed) and publishes
  `position = 0`, `playing = false` (`:350-351`); when the offline read or the token
  request then fails, the catch (`:409-417`) leaves `mediaRef === null` with the track on
  screen at 0:00. `togglePlay` then returns immediately (`:614`,
  `if (!media || !track) return`), which is exactly why "stop, then play" is the only
  recovery: `close()` → `playTrack()` runs `loadSource` again.
- **Broken prefetches are promoted.** `canSwap` (`lookahead.ts:99-106`) checks the index
  and the token expiry only; `advance` (`:554`) hands the boundary to that element
  without looking at whether it loaded. The idle element's own `error`/`pause` events are
  filtered out while it is not `mediaRef` (`:806-830`), so a dead prefetch is invisible
  until it is swapped in.
- **No resume handling.** There is no `visibilitychange`, `pageshow` or `freeze` listener
  anywhere in `frontend/src/player/` (the only `visibilitychange` in the app is
  `downloads/DownloadsProvider.tsx:139`). A page that was frozen comes back with whatever
  state it left behind.
- **Token lifetime.** Media tokens live 900 s (`backend/app/core/config.py:25`,
  `:170`). The active element's expiry is consulted in exactly one place
  (`togglePlay`, `:619`), so a long freeze can leave a `src` that cannot load, and the
  failure is swallowed by the `error` path.

Not the cause (checked and excluded): muted or volume-0 prefetch, a swap that forgets to
call `play()`, an in-app position timer, stale listener cleanup.

## Approach

Keep every *decision* pure and testable, as #11 did with `lookahead.ts`. The provider
becomes a thin adapter: it owns elements and React state, and asks the pure modules what
to publish and whether to repair.

### 1. `frontend/src/player/mediaElement.ts` (new, pure)

The smallest shape an element has to expose, plus the readiness vocabulary. It imports
nothing from the other player modules, so `lookahead.ts` and `playback.ts` can both use it
without a cycle (the 5 s expiry margin moves here and `lookahead.isExpired` keeps its
signature, reading the shared constant).

```ts
export const HAVE_NOTHING = 0;
export const HAVE_METADATA = 1;
export const HAVE_CURRENT_DATA = 2;
export const EXPIRY_MARGIN_MS = 5_000;

export interface PlayableElement {
  readonly src: string;
  currentTime: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly readyState: number;
  readonly error: unknown;
  play(): Promise<void>;
  pause(): void;
}

/** `"none"` when the element could still produce audio. */
export type SourceProblem = "none" | "no-src" | "error" | "expired" | "unloaded";
export function sourceProblem(
  element: PlayableElement,
  options: { expiresAt: number; now?: number },
): SourceProblem;

/** Whether the element is audible right now, not merely "asked to play". */
export function isProducingAudio(element: PlayableElement): boolean;
```

`sourceProblem` checks, in order: empty `src` → `"no-src"`; a media error → `"error"`; a
past expiry margin (or `expiresAt === 0`) → `"expired"`; `readyState < HAVE_METADATA` →
`"unloaded"`. `isProducingAudio` requires `!paused && !ended && error === null &&
readyState >= HAVE_CURRENT_DATA && src !== ""`.

`HTMLMediaElement` satisfies `PlayableElement` structurally, so the provider passes its
real elements with no adapter.

### 2. `frontend/src/player/playback.ts` (new, pure)

```ts
export type PlayOutcome =
  | { status: "playing" }
  | { status: "unusable"; problem: SourceProblem }
  | { status: "rejected"; error: unknown }
  | { status: "stalled" };

export interface StartOptions {
  expiresAt: number;
  now?: number;
  timeoutMs?: number;
  /** Injected timer so the never-settling case is testable in Node. */
  wait?: (ms: number) => Promise<unknown>;
}

/** Call `play()` exactly once and report what the element actually did. */
export function startPlayback(
  element: PlayableElement,
  options: StartOptions,
): Promise<PlayOutcome>;

/** Pause the outgoing element, then start the incoming one. */
export function swapPlayback(input: {
  incoming: PlayableElement;
  outgoing: PlayableElement | null;
  expiresAt: number;
  now?: number;
  timeoutMs?: number;
  wait?: (ms: number) => Promise<unknown>;
}): Promise<PlayOutcome>;

export type Repair = "none" | "resume" | "reload";
export function repairFor(
  outcome: PlayOutcome,
  retryUsed: boolean,
): Repair;

export interface ReconcileDecision {
  playing: boolean;
  repair: Repair;
  /** Position to reload at: the one the user saw, never a silent 0. */
  position: number;
}
export function reconcilePlayback(input: {
  element: PlayableElement | null;
  intent: "playing" | "paused";
  expiresAt: number;
  position: number;
  now?: number;
}): ReconcileDecision;
```

Rules, each pinned by a test:

- `startPlayback` refuses an unusable source **before** calling `play()`
  (`{status:"unusable"}`) — an expired `src` is never played and hoped for.
- `play()` is called exactly once; a synchronous throw and a rejected promise both give
  `{status:"rejected"}`.
- The promise resolving is **not** proof of playback: the outcome is `"playing"` only when
  `isProducingAudio(element)` is true afterwards, otherwise `"stalled"`.
- A promise that never settles is resolved by the injected timer and reported as
  `"stalled"` (or `"playing"` if the element is in fact producing audio) — this is the
  first symptom.
- `repairFor`: `playing` → `"none"`; `unusable` → `"reload"`; `rejected` → `"reload"`
  (a fresh source; autoplay policy is not source-related); `stalled` → `"resume"` the
  first time, `"reload"` once a retry was already spent.
- `reconcilePlayback`: intent `paused` → publish `false`, repair `"none"`. Element
  missing or `sourceProblem !== "none"` → publish `false`, repair `"reload"`, position =
  the remembered position (falling back to `element.currentTime` only when nothing was
  remembered). Healthy but paused with intent `playing` → publish `false`, repair
  `"resume"`. Healthy and producing audio → publish `true`, repair `"none"`. A healthy,
  playing element is never reloaded.

### 3. `canSwap` refuses an unusable prefetch (`lookahead.ts`)

`PrefetchHandle` gains the readiness snapshot it needs, and `canSwap` returns `false` when
that snapshot has an error, never loaded (`readyState < HAVE_METADATA`), has no `src`, or
is past the expiry margin. `advance` then falls through to `loadSource` as it already does
for a missing or expired prefetch.

```ts
export interface PrefetchHandle {
  index: number;
  expiresAt: number;
  /** Snapshot of the idle element holding the source. */
  element: PlayableElement | null;
}
```

The snapshot is required (not optional): a caller that cannot say whether the element
loaded must not be allowed to claim a swap.

### 4. Provider wiring (`PlayerProvider.tsx`)

- **Delete `attemptPlay`.** Every start goes through `startPlayback`, and every outcome is
  published through one helper:

  ```
  startAndPublish(media, track):            # single entry point for the five sites
    startPlayback(media, { expiresAt })
      → "playing"                      → setPlaying(true), retryRef = 0
      → repairFor(...) === "reload"    → setPlaying(false), loadSource(track, true, lastPositionRef)
      → repairFor(...) === "resume"    → setPlaying(false), startAndPublish(media, track) again
  ```

  Guarded by `mediaRef.current !== media` (a later action took over) so a stale outcome
  can never publish over newer state, and by `retryRef` so a genuinely broken source
  escalates resume → reload → give up once, like `handleError` already does.
- **Never publish "playing" from state alone.** `swapTrack` publishes `playing` only when
  the swap outcome is `"playing"`; otherwise the boundary falls back to
  `loadSource(track, true, 0)`.
- **Remembered position.** `lastPositionRef` records every position the UI publishes
  (`timeupdate`, `seek`, `durationchange` clamp, `swapTrack`'s legitimate 0 for a new
  track). The failure paths (`loadSource`'s catch, `handleError`, a stalled start) read it
  rather than `media.currentTime || 0`, so a failed reload can no longer overwrite the
  user's position with 0.
- **`togglePlay` and the same-track resume in `playTrack`** stop returning early:
  - no element → `loadSource(track, true, lastPositionRef.current)`;
  - `sourceProblem !== "none"` (no `src`, an error, or an expired token) →
    `loadSource(track, true, remembered)`;
  - otherwise → `startAndPublish(media, track)`.
- **Resume effect.** One effect binds `visibilitychange` (only when
  `document.visibilityState === "visible"`) and `pageshow`/`pagehide`. On resume it calls
  `reconcilePlayback` and acts: `"reload"` → `loadSource(track, playingRef.current,
  decision.position)`, `"resume"` → `startAndPublish`, otherwise just
  `setPlaying(decision.playing)`.

## Round 1 review corrections

The adversary review found the pure modules right and the provider driving them wrong.
Things above that the branch now does differently, and why:

- **A start straight after `load()` is not a resume.** `load()` resets `readyState` to
  `HAVE_NOTHING`, so `sourceProblem`'s `"unloaded"` reason refused every ordinary start
  (`playTrack`, the slow `advance`, `previous`, every repair reload). `startFreshPlayback`
  is the entry point for that site and judges only the problems a load cannot fix;
  `startPlayback` keeps the strict check for resuming an element that should already be
  loaded. Both are decided in `mediaElement.ts` and pinned by tests.
- **The retry cap is explicit, not implicit.** `repairFor(outcome, budget)` takes a
  `RepairBudget { repairs, reloads }` and returns `"give-up"` past `MAX_REPAIRS = 2` or
  `MAX_RELOADS = 1`. `recoveryFor` folds that with the user's intent; the provider only
  executes it. The `canplay` handler that reset the counter on every load — which made the
  reload → fail → reload loop unbounded — is gone, and the counters reset only in
  `togglePlay`, `playTrack`, `advance`, `previous`, the swap and the resume effect.
- **`swapPlayback` is gone.** The provider's `detach()` already pauses the outgoing
  element and drops its source, so the pure pause was a second owner of "silence the
  outgoing" pinning a call shape the provider never performed. The swap now re-points
  `mediaRef`, detaches the outgoing, and hands the incoming element to the shared
  `startAndPublish` path, so a stalled swap gets the same bounded repair as any start.
- **"playing" is published from the element, never from the event.** The `play` listener
  publishes `isProducingAudio(element)`, so the swap can no longer tell the OS "playing"
  at position 0 before anything is audible.
- **Intent is explicit.** `intentRef` records what the user asked for, separately from
  what the element proved. A provisional pause while a source loads, the pause an element
  fires when it reaches its end, and a failed start are not requests for silence;
  `recoveryFor` and `loadSource` consult the intent, so a pause during a pending `play()`
  is never undone.
- **The buttons use the tested policy.** `togglePlay` and `playTrack` call the same
  `reconcileNow` helper as the resume effect, so `reconcilePlayback`'s three-way rule is
  the only copy.

## Test-first order for the Builder

The decisions are pure and the element handles are injected, so all of this runs in the
existing `environment: "node"` vitest config. No jsdom, no `@testing-library`, no new
dependency.

1. **`mediaElement` (red → green).** `sourceProblem` for each reason and for a healthy
   source; `isProducingAudio` false while paused, false below `HAVE_CURRENT_DATA`, true
   only when audible.
2. **`playback` (red → green).** The five behaviours the brief names:
   - a swap calls `play()` on the incoming element exactly once and pauses the outgoing
     one;
   - a `play()` rejection produces `{status:"rejected"}`, `repairFor` → `"reload"`, and
     `reconcilePlayback` afterwards publishes `playing: false`;
   - a `play()` promise that never settles is detected by the injected timer and repaired
     (`"stalled"` → `"resume"`, then `"reload"` on the second attempt);
   - a `play()` that resolves while the element is still `paused` is not reported as
     `"playing"`;
   - `reconcilePlayback` reloads at the remembered position when the element is unusable,
     reloads when `src` is empty / an error object is set / the token expired, does not
     reload a healthy playing element, and publishes `playing: false` when it cannot
     confirm audio.
3. **`canSwap` (red → green).** An errored, never-loaded, `src`-less or expiring prefetch
   is refused; a healthy, unexpired one of the right index is accepted.
4. **Provider wiring (green, no unit test).** React effects and real `HTMLMediaElement`s
   cannot be driven in this runner — there is no jsdom — so the wiring itself is verified
   by `tsc` (`npm run build`), by the mutation checks below, and by the manual checklist.
   No test pretends to cover it.
5. **Mutation checks**, each seen failing then reverted:
   - make `startPlayback` report `"playing"` without `isProducingAudio` → the
     "resolved but paused" test fails;
   - drop the timer race → the never-settling test times out;
   - drop the `sourceProblem` pre-check → the expired-`src` test fails;
   - make `canSwap` ignore the element snapshot → the errored/never-loaded prefetch tests
     fail;
   - publish `playing` optimistically in `swapTrack` → no unit test covers it; this one is
     a manual-checklist item, stated as such.
6. **Full local pass:** `env -u LD_LIBRARY_PATH npm test` and
   `env -u LD_LIBRARY_PATH npm run build` in `frontend/`, both pasted into the PR.

## Manual check (device)

On an installed PWA (Android Chrome and iOS Safari), with a playlist of at least three
songs and the phone locked for **more than five minutes, across at least one track
boundary** (this also crosses the 900 s media-token lifetime on a long item):

1. **Audio and the OS clock agree.** When the screen is locked and one song ends, the next
   one is audible, and the lock-screen position advances in step with what you hear
   (within a second both immediately after the swap and again four minutes later).
2. **No silent "playing".** If a track boundary cannot start, the lock screen shows
   *paused*, not a running clock over silence; pressing play on the lock screen starts
   audio from the position the bar shows.
3. **Unlock and compare.** Unlock: the bar's title, play/pause icon, position and duration
   match the audio that is playing (or the paused state you are actually in).
4. **The play button alone recovers.** Let a signed token expire while the page is
   frozen, then press play once without touching stop: the track reloads at the position
   you were at and starts. (Do *not* test this by killing the network: a killed network
   makes the reload impossible unless an offline copy exists, so it can only pass by
   accident.)
5. **Both advance paths.** Verify a playlist advance *and* a single track ending behave
   the same way (single track: the bar stops at the end, paused, at the end position).
6. **No regression from #11.** Lock-screen next/previous/seek still drive the app, and
   skipping from the lock screen still prefetches the following song.
7. **The repair is not hammering the API.** With the screen off across several track
   boundaries, watch the backend access log (or the network panel of a connected
   debugger): `/api/media/{asset}/token` is requested about once per track boundary plus
   once per failed start — never repeatedly for the same track. A reload loop would show
   as the same asset being re-tokenised every few seconds while nothing plays.

## Out of scope

- Persisting playback state across a real reload (no current track/queue/position
  survives today) — separate feature.
- Any backend change, including the 900 s token TTL.
- `#32` work in `frontend/src/{lib,components,pages}`.

## Risks

| Risk | Mitigation |
| --- | --- |
| A slow `play()` is misread as stalled and repaired mid-buffer | the timer only fires when `isProducingAudio` is false, and the first repair is `"resume"` (same source), not a reload |
| Timer throttling while the screen is off makes the timeout late | the timeout is a safety net; correctness comes from `visibilitychange`/`pageshow` reconciliation on resume |
| An extra token request when a repair reloads | only on failure, and the reload is capped: `MAX_RELOADS = 1` and `MAX_REPAIRS = 2` per start, then `repairFor` returns `"give-up"` and the player stays paused until the user presses play. A source that cannot start therefore costs at most one extra token, never a loop |
| A pause arriving while `play()` is pending is undone by a repair | `recoveryFor` returns `"none"` for a paused intent, `loadSource` re-checks the intent before starting, and `detach` (not the repair) silences the outgoing element |
| Publishing `paused` while audio actually plays (false negative) | `isProducingAudio` is the same check `swapTrack` uses to publish `true`; a paused publication is recoverable with one press, a silent "playing" is not |
| The resume effect fighting the user's pause | `reconcilePlayback` takes the intent (`intentRef`) and never resumes from a paused intent |
