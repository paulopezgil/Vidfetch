import { describe, expect, it } from "vitest";
import {
  EXPIRY_MARGIN_MS,
  HAVE_CURRENT_DATA,
  HAVE_METADATA,
  HAVE_NOTHING,
  freshSourceProblem,
  isProducingAudio,
  sourceProblem,
  type PlayableElement,
} from "./mediaElement";

const NOW = Date.parse("2026-01-01T00:00:00Z");

/**
 * Stand-in for a media element. The real one is a browser object this runner
 * cannot create, which is exactly why `mediaElement` and `playback` take the
 * narrow `PlayableElement` shape instead of an `HTMLMediaElement`.
 */
function makeElement(overrides: Partial<PlayableElement> = {}): PlayableElement {
  return {
    src: "https://api.test/api/media/asset-1?token=signed",
    currentTime: 0,
    paused: true,
    ended: false,
    readyState: HAVE_METADATA,
    error: null,
    play: async () => {},
    pause: () => {},
    ...overrides,
  };
}

function healthy(overrides: Partial<PlayableElement> = {}): PlayableElement {
  return makeElement({
    currentTime: 12,
    paused: false,
    readyState: HAVE_CURRENT_DATA,
    ...overrides,
  });
}

describe("sourceProblem", () => {
  it("accepts a loaded, unexpired source", () => {
    expect(sourceProblem(makeElement(), { expiresAt: NOW + 60_000, now: NOW })).toBe(
      "none",
    );
  });

  it("reports a missing src as no-src", () => {
    // What `detach()` leaves behind: the element still exists, it has no source.
    expect(sourceProblem(makeElement({ src: "" }), { expiresAt: NOW + 60_000, now: NOW })).toBe(
      "no-src",
    );
  });

  it("reports a media error as error", () => {
    const broken = makeElement({ error: { code: 4, message: "MEDIA_ERR_SRC_NOT_SUPPORTED" } });
    expect(sourceProblem(broken, { expiresAt: NOW + 60_000, now: NOW })).toBe("error");
  });

  it("reports a source past the expiry margin as expired", () => {
    expect(sourceProblem(makeElement(), { expiresAt: NOW + 5_000, now: NOW })).toBe(
      "expired",
    );
    expect(sourceProblem(makeElement(), { expiresAt: 0, now: NOW })).toBe("expired");
  });

  it("keeps a source valid one millisecond past the margin", () => {
    expect(
      sourceProblem(makeElement(), {
        expiresAt: NOW + EXPIRY_MARGIN_MS + 1,
        now: NOW,
      }),
    ).toBe("none");
  });

  it("reports an element that never loaded as unloaded", () => {
    expect(
      sourceProblem(makeElement({ readyState: HAVE_NOTHING }), {
        expiresAt: NOW + 60_000,
        now: NOW,
      }),
    ).toBe("unloaded");
  });

  it("prefers the source problem over the readiness of an errored element", () => {
    // An errored element usually drops back to HAVE_NOTHING; the error is the
    // actionable part, and the recovery for both is the same reload.
    expect(
      sourceProblem(makeElement({ readyState: HAVE_NOTHING, error: { code: 2 } }), {
        expiresAt: NOW + 60_000,
        now: NOW,
      }),
    ).toBe("error");
  });
});

describe("freshSourceProblem", () => {
  const OPTIONS = { expiresAt: NOW + 60_000, now: NOW };

  it("does not refuse a source that was just assigned", () => {
    // `media.src = url; media.load()` leaves the element at HAVE_NOTHING by
    // spec. That is the normal state of a source about to play, and reading it
    // as a problem is what refused every ordinary start.
    expect(freshSourceProblem(makeElement({ readyState: HAVE_NOTHING }), OPTIONS)).toBe(
      "none",
    );
  });

  it("agrees with sourceProblem on the problems that survive loading", () => {
    expect(freshSourceProblem(makeElement({ src: "" }), OPTIONS)).toBe("no-src");
    expect(freshSourceProblem(makeElement({ error: { code: 3 } }), OPTIONS)).toBe(
      "error",
    );
    expect(freshSourceProblem(makeElement(), { expiresAt: 0, now: NOW })).toBe(
      "expired",
    );
  });

  it("still reports a source that never loaded once it has had the chance", () => {
    // The stale-readiness reason stays available for callers that resume an
    // element which was supposed to be loaded already.
    expect(sourceProblem(makeElement({ readyState: HAVE_NOTHING }), OPTIONS)).toBe(
      "unloaded",
    );
  });
});

describe("isProducingAudio", () => {
  it("is true only for an element that is audible now", () => {
    expect(isProducingAudio(healthy())).toBe(true);
  });

  it("is false while paused", () => {
    expect(isProducingAudio(healthy({ paused: true }))).toBe(false);
  });

  it("is false without current audio data", () => {
    // `play()` resolving after a swap still means buffering: no sound yet.
    expect(isProducingAudio(healthy({ readyState: HAVE_METADATA }))).toBe(false);
  });

  it("is false when the element ended", () => {
    expect(isProducingAudio(healthy({ ended: true }))).toBe(false);
  });

  it("is false when the element carries an error", () => {
    expect(isProducingAudio(healthy({ error: { code: 4 } }))).toBe(false);
  });

  it("is false without a source", () => {
    expect(isProducingAudio(healthy({ src: "" }))).toBe(false);
  });
});
