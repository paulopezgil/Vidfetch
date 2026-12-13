import {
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
 * failure later. `play()` is then called exactly once — never retried here, so
 * a caller that publishes state can rely on one outcome per request.
 */
export function startPlayback(
  element: PlayableElement,
  options: StartOptions,
): Promise<PlayOutcome> {
  const problem = sourceProblem(element, {
    expiresAt: options.expiresAt,
    now: options.now,
  });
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
export type Repair = "none" | "resume" | "reload";

/**
 * Recovery for an outcome that is not `"playing"`.
 *
 * `stalled` re-presses play on the same, already buffered element first: a
 * reload would throw that buffer away. `rejected` and `unusable` need a fresh
 * source, which is what `loadSource` mints.
 */
export function repairFor(outcome: PlayOutcome, retryUsed: boolean): Repair {
  switch (outcome.status) {
    case "playing":
      return "none";
    case "unusable":
    case "rejected":
      return "reload";
    case "stalled":
      return retryUsed ? "reload" : "resume";
  }
}

/**
 * Pause what was audible, then start what should replace it.
 *
 * The outgoing element is paused before the incoming one is asked to play, so a
 * refused swap can never leave two sources running at once.
 */
export function swapPlayback(input: {
  incoming: PlayableElement;
  outgoing: PlayableElement | null;
  expiresAt: number;
  now?: number;
  timeoutMs?: number;
  clock?: PlayClock;
}): Promise<PlayOutcome> {
  const { incoming, outgoing } = input;
  if (outgoing && outgoing !== incoming) outgoing.pause();
  return startPlayback(incoming, {
    expiresAt: input.expiresAt,
    now: input.now,
    timeoutMs: input.timeoutMs,
    clock: input.clock,
  });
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
