/**
 * What one media element can tell the player about itself.
 *
 * The provider owns real `HTMLMediaElement`s, but every decision about them
 * lives in pure modules so it can be tested in Node. This is the smallest shape
 * those modules need; a real element satisfies it structurally, so nothing in
 * the provider has to be adapted.
 */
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

/** `HTMLMediaElement.readyState` values, named so the checks read as intent. */
export const HAVE_NOTHING = 0;
export const HAVE_METADATA = 1;
export const HAVE_CURRENT_DATA = 2;

/**
 * Refresh a source slightly before the server-side expiry.
 *
 * Shared with `lookahead.isExpired` so the prefetch swap and the active-element
 * check can never disagree about how much of the token is left.
 */
export const EXPIRY_MARGIN_MS = 5_000;

/**
 * Why an element cannot play as it stands, or `"none"` when it still can.
 *
 * The order is the actionable one: a media error usually drops `readyState`
 * back to `HAVE_NOTHING`, and the error is the reason worth reporting.
 */
export type SourceProblem =
  | "none"
  | "no-src"
  | "error"
  | "expired"
  | "unloaded";

export function sourceProblem(
  element: PlayableElement,
  options: { expiresAt: number; now?: number },
): SourceProblem {
  return checkSource(element, options, true);
}

/**
 * Why a source that was *just assigned* cannot play, or `"none"`.
 *
 * `media.src = url; media.load()` puts the element back at `HAVE_NOTHING` by
 * spec, so the state right after a load is `"unloaded"` — that is a source
 * waiting to be read, not a broken one. Only the problems loading cannot fix
 * (`"no-src"`, `"error"`, `"expired"`) refuse the start; readiness is judged
 * afterwards, by `isProducingAudio`.
 */
export function freshSourceProblem(
  element: PlayableElement,
  options: { expiresAt: number; now?: number },
): SourceProblem {
  return checkSource(element, options, false);
}

/**
 * Shared check, in the actionable order: a media error usually drops
 * `readyState` back to `HAVE_NOTHING`, and the error is the reason worth
 * reporting. `requireLoaded` is the one difference between a resume of an
 * element that should already be loaded and the start of a fresh one.
 */
function checkSource(
  element: PlayableElement,
  options: { expiresAt: number; now?: number },
  requireLoaded: boolean,
): SourceProblem {
  const now = options.now ?? Date.now();
  if (!element.src) return "no-src";
  if (element.error !== null && element.error !== undefined) return "error";
  // `expiresAt === 0` means nothing was ever resolved for this element.
  if (options.expiresAt === 0 || now >= options.expiresAt - EXPIRY_MARGIN_MS) {
    return "expired";
  }
  if (requireLoaded && element.readyState < HAVE_METADATA) return "unloaded";
  return "none";
}

/**
 * Whether the element is audible right now.
 *
 * This is the only acceptable basis for publishing "playing": a resolved
 * `play()` promise means the request was granted, not that sound is coming out.
 */
export function isProducingAudio(element: PlayableElement): boolean {
  return (
    element.src !== "" &&
    !element.paused &&
    !element.ended &&
    (element.error === null || element.error === undefined) &&
    element.readyState >= HAVE_CURRENT_DATA
  );
}
