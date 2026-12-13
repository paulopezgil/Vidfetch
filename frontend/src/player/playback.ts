import {
  freshSourceProblem,
  isProducingAudio,
  sourceProblem,
  type PlayableElement,
  type SourceProblem,
} from "./mediaElement";

/**
 * How long a `play()` promise may stay pending before the player stops waiting
 * for it.
 *
 * `play()` resolving is not evidence of sound: on a locked phone Chrome can
 * leave the promise pending indefinitely while the element makes no noise,
 * which is why the player used to publish "playing" for a whole track that
 * nobody could hear. The timer is only a safety net — the authoritative check
 * is `isProducingAudio` — so it waits long enough that a normal buffering start
 * never trips it.
 */
export const DEFAULT_PLAY_TIMEOUT_MS = 5_000;

/** What the element actually did after being asked to play. */
export type PlayOutcome =
  | { status: "playing" }
  | { status: "unusable"; problem: SourceProblem }
  | { status: "rejected"; error: unknown }
  | { status: "stalled" };

/**
 * Timer used to stop waiting for a pending `play()`.
 *
 * Injected so the timeout is drivable in Node, and so a test never leaves a
 * real timer behind. `schedule` returns its own cancel function.
 */
export interface PlayClock {
  schedule(ms: number, callback: () => void): () => void;
}

const defaultClock: PlayClock = {
  schedule(ms, callback) {
    const timer = setTimeout(callback, ms);
    return () => clearTimeout(timer);
  },
};

export interface StartOptions {
  /** Epoch milliseconds after which the element's source must not be used. */
  expiresAt: number;
  now?: number;
  timeoutMs?: number;
  clock?: PlayClock;
}

/**
 * Ask `element` to play and report what it actually did.
 *
 * The source is checked first: an element whose signed URL expired while the
 * page was frozen is unusable, and playing it would only produce a silent
 * failure later. This variant is for *resuming* an element that should already
 * be loaded, so a source that never read its metadata is refused too; a start
 * straight after `load()` must use `startFreshPlayback` instead.
 *
 * `play()` is then called exactly once — never retried here, so a caller that
 * publishes state can rely on one outcome per request.
 */
export function startPlayback(
  element: PlayableElement,
  options: StartOptions,
): Promise<PlayOutcome> {
  return requestPlay(element, options, sourceProblem(element, options));
}

/**
 * Start an element whose source was assigned a moment ago.
 *
 * `media.src = url; media.load()` resets `readyState` to `HAVE_NOTHING`, so
 * every ordinary start — `playTrack`, the slow `advance`, `previous`, and every
 * repair reload — is an element that has not read a byte yet. Judging that as
 * unusable refused all of them; only the problems a load cannot fix stop this
 * start, and whether sound is actually coming out is decided afterwards by
 * `isProducingAudio`.
 */
export function startFreshPlayback(
  element: PlayableElement,
  options: StartOptions,
): Promise<PlayOutcome> {
  return requestPlay(element, options, freshSourceProblem(element, options));
}

/** Refuse an unusable source, or ask the element to play it exactly once. */
function requestPlay(
  element: PlayableElement,
  options: StartOptions,
  problem: SourceProblem,
): Promise<PlayOutcome> {
  if (problem !== "none") {
    return Promise.resolve({ status: "unusable", problem });
  }

  const settle = (): PlayOutcome =>
    isProducingAudio(element)
      ? { status: "playing" }
      : { status: "stalled" };

  let requested: Promise<void>;
  try {
    requested = Promise.resolve(element.play());
  } catch (error) {
    return Promise.resolve({ status: "rejected", error });
  }

  const clock = options.clock ?? defaultClock;
  const timeoutMs = options.timeoutMs ?? DEFAULT_PLAY_TIMEOUT_MS;

  return new Promise<PlayOutcome>((resolve) => {
    let settled = false;
    let cancel: (() => void) | null = null;
    const finish = (outcome: PlayOutcome) => {
      if (settled) return;
      settled = true;
      if (cancel) cancel();
      resolve(outcome);
    };

    // A promise that never settles is the reported bug; the timer covers it,
    // but an element that is in fact audible wins regardless.
    cancel = clock.schedule(timeoutMs, () => finish(settle()));
    requested.then(
      () => finish(settle()),
      (error: unknown) => finish({ status: "rejected", error }),
    );
  });
}

/** What the player should do about an outcome it just published. */
export type Repair = "none" | "resume" | "reload" | "give-up";

/**
 * Repairs one start may trigger before the player stops trying.
 *
 * Bound on purpose: every `"reload"` mints a fresh media token over the
 * network, so a source that cannot start must end in `"give-up"` and wait for
 * the user instead of reloading forever.
 */
export const MAX_REPAIRS = 2;

/** Reloads one start may trigger. One reload per failure, never a loop. */
export const MAX_RELOADS = 1;

/** How much recovery a start has already spent. */
export interface RepairBudget {
  /** Repairs attempted since the start was requested. */
  repairs: number;
  /** Of those, the ones that loaded a fresh source. */
  reloads: number;
}

/** Budget for a start that has not been repaired yet. */
export function freshRepairBudget(): RepairBudget {
  return { repairs: 0, reloads: 0 };
}

/**
 * Recovery for an outcome that is not `"playing"`, and the end of the line.
 *
 * `stalled` re-presses play on the same, already buffered element first: a
 * reload would throw that buffer away. `rejected` and `unusable` need a fresh
 * source, which is what `loadSource` mints — but that costs a token request, so
 * it happens at most `MAX_RELOADS` times and at most `MAX_REPAIRS` repairs are
 * spent before the player gives up and stays paused.
 */
export function repairFor(outcome: PlayOutcome, budget: RepairBudget): Repair {
  if (outcome.status === "playing") return "none";

  const repairs = Math.max(0, budget.repairs);
  const reloads = Math.max(0, budget.reloads);
  if (repairs >= MAX_REPAIRS) return "give-up";
  const mayReload = reloads < MAX_RELOADS;

  switch (outcome.status) {
    case "unusable":
    case "rejected":
      // Nothing but a fresh source can help, and it is not free.
      return mayReload ? "reload" : "give-up";
    case "stalled":
      // The source is loaded and unexpired, so press play on it once before
      // throwing its buffer away.
      if (repairs === 0) return "resume";
      return mayReload ? "reload" : "give-up";
  }
}

/** What to do after a start attempt, once the user's wish is accounted for. */
export type Recovery = "none" | "resume" | "reload" | "give-up";

/**
 * The whole decision after a start that did not produce audio.
 *
 * `repairFor` picks the repair the outcome asks for; this refuses it when the
 * user asked for silence while `play()` was in flight. A pause is never undone
 * by a repair: only the user's own press starts audio again.
 */
export function recoveryFor(
  outcome: PlayOutcome,
  budget: RepairBudget,
  intent: PlaybackIntent,
): Recovery {
  const repair = repairFor(outcome, budget);
  if (repair === "none" || repair === "give-up") return repair;
  return intent === "paused" ? "none" : repair;
}

/** Whether the player was supposed to be making sound. */
export type PlaybackIntent = "playing" | "paused";

/** What to publish, and what to do about the element it was based on. */
export interface ReconcileDecision {
  /** Whether the UI and the OS may claim playback is running. */
  playing: boolean;
  repair: Repair;
  /** Position a reload must resume at: the one the user saw whenever known. */
  position: number;
}

/**
 * Compare what should be happening with what an element can prove.
 *
 * Used after a swap, after a resume from a frozen page, and wherever the app
 * would otherwise publish playback from its own state alone. A reload always
 * resumes at `position` — the position the user saw — because a failed load has
 * already thrown away the element's own `currentTime`.
 */
export function reconcilePlayback(input: {
  element: PlayableElement | null;
  intent: PlaybackIntent;
  expiresAt: number;
  /** Last position the UI published. */
  position: number;
  now?: number;
}): ReconcileDecision {
  const position = Number.isFinite(input.position) && input.position > 0
    ? input.position
    : 0;

  if (input.intent === "paused") {
    return { playing: false, repair: "none", position };
  }

  const element = input.element;
  if (!element) {
    return { playing: false, repair: "reload", position };
  }

  const problem = sourceProblem(element, {
    expiresAt: input.expiresAt,
    now: input.now,
  });
  if (problem !== "none") {
    // No src, an error, an expired token or a source that never loaded: the
    // element cannot start by itself, so ask for a fresh source at the last
    // known position instead of restarting the track at 0.
    return { playing: false, repair: "reload", position };
  }

  if (isProducingAudio(element)) {
    return { playing: true, repair: "none", position };
  }

  // Loaded but not audible: the OS paused it, or it is still buffering. The
  // source is still good, so press play again rather than reloading it.
  return { playing: false, repair: "resume", position };
}
