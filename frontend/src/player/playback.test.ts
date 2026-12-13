import { describe, expect, it, vi } from "vitest";
import { HAVE_CURRENT_DATA, HAVE_METADATA, HAVE_NOTHING } from "./mediaElement";
import {
  MAX_RELOADS,
  MAX_REPAIRS,
  freshRepairBudget,
  reconcilePlayback,
  recoveryFor,
  repairFor,
  startFreshPlayback,
  startPlayback,
  type PlayOutcome,
} from "./playback";

const NOW = Date.parse("2026-01-01T00:00:00Z");
const EXPIRES_AT = NOW + 10 * 60_000;

interface FakeElementOptions {
  /** What `play()` does: resolve, reject, never settle, or throw. */
  play?: () => Promise<void>;
  paused?: boolean;
  readyState?: number;
  error?: unknown;
  src?: string;
  currentTime?: number;
  ended?: boolean;
  /** Applied when playback actually starts, like a real element's `play` event. */
  onPlaying?: () => void;
}

/** Minimal element double: records the calls the decisions are judged on. */
function fakeElement(options: FakeElementOptions = {}) {
  const state = {
    src: options.src ?? "https://api.test/api/media/asset-1?token=signed",
    currentTime: options.currentTime ?? 0,
    paused: options.paused ?? true,
    ended: options.ended ?? false,
    readyState: options.readyState ?? HAVE_METADATA,
    error: options.error ?? null,
  };
  const calls: string[] = [];
  const play = vi.fn(() => {
    calls.push("play");
    if (options.play) return options.play();
    // A normal start: the element begins producing audio.
    state.paused = false;
    state.readyState = HAVE_CURRENT_DATA;
    options.onPlaying?.();
    return Promise.resolve();
  });
  const pause = vi.fn(() => {
    calls.push("pause");
    state.paused = true;
  });
  // Getters, not a snapshot: the decisions must read the element as it is when
  // they run, which is the whole point of the fix.
  const element = {
    get src() {
      return state.src;
    },
    get currentTime() {
      return state.currentTime;
    },
    set currentTime(value: number) {
      state.currentTime = value;
    },
    get paused() {
      return state.paused;
    },
    get ended() {
      return state.ended;
    },
    get readyState() {
      return state.readyState;
    },
    get error() {
      return state.error;
    },
    play,
    pause,
  };
  return { state, calls, play, pause, element };
}

/**
 * Element whose `play()` never settles, with the inflight promise exposed so a
 * test can decide what the player sees while the browser says nothing at all.
 */
function neverSettlingElement() {
  const base = fakeElement({ play: () => new Promise<void>(() => {}) });
  return base;
}

/** Clock double: the test decides when the play timeout fires. */
function manualClock() {
  let fire: (() => void) | null = null;
  const cancelled = vi.fn();
  const schedule = vi.fn((_ms: number, callback: () => void) => {
    fire = callback;
    return () => {
      cancelled();
      fire = null;
    };
  });
  return {
    clock: { schedule },
    elapse: () => {
      if (!fire) throw new Error("no timer was scheduled");
      fire();
    },
    scheduled: () => fire !== null,
    cancelled,
  };
}

/** Let the promise callbacks run without advancing the clock. */
async function flush(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("startPlayback", () => {
  it("calls play() exactly once and reports playing only when the element is audible", async () => {
    const target = fakeElement();

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(target.play).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ status: "playing" });
    expect(target.state.paused).toBe(false);
  });

  it("never plays a source whose token expired while the page was frozen", async () => {
    const target = fakeElement();

    const outcome = await startPlayback(target.element, {
      expiresAt: NOW + 5_000,
      now: NOW,
    });

    expect(target.play).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: "unusable", problem: "expired" });
  });

  it("never plays an element that has no source", async () => {
    const target = fakeElement({ src: "" });

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(target.play).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: "unusable", problem: "no-src" });
  });

  it("reports a rejected play() instead of pretending playback started", async () => {
    const target = fakeElement({
      play: () => Promise.reject(new Error("NotAllowedError")),
    });

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(target.play).toHaveBeenCalledTimes(1);
    expect(outcome.status).toBe("rejected");
  });

  it("reports a play() that throws synchronously instead of throwing at the caller", async () => {
    const target = fakeElement({
      play: () => {
        throw new Error("InvalidStateError");
      },
    });

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(outcome.status).toBe("rejected");
  });

  it("does not report playing when play() resolves but the element is still paused", async () => {
    // The reported bug: the promise is rounded off, the audio pipeline is not.
    const target = fakeElement({ play: () => Promise.resolve() });

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(outcome.status).toBe("stalled");
  });

  it("does not report playing before the element has current audio data", async () => {
    const target = fakeElement({
      play: () => {
        target.state.paused = false;
        target.state.readyState = HAVE_METADATA;
        return Promise.resolve();
      },
    });

    const outcome = await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(outcome.status).toBe("stalled");
  });

  it("detects a play() promise that never settles", async () => {
    // With a locked screen Chrome can leave the promise pending forever; the
    // player used to sit in "playing" for the whole track.
    const target = neverSettlingElement();
    const timer = manualClock();

    const pending = startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
      timeoutMs: 1_000,
      clock: timer.clock,
    });
    await flush();

    expect(timer.scheduled()).toBe(true);
    expect(timer.clock.schedule).toHaveBeenCalledWith(1_000, expect.any(Function));
    expect(target.play).toHaveBeenCalledTimes(1);

    timer.elapse();
    await expect(pending).resolves.toEqual({ status: "stalled" });
  });

  it("stops waiting for a pending play() that is in fact producing audio", async () => {
    const target = neverSettlingElement();
    target.state.paused = false;
    target.state.readyState = HAVE_CURRENT_DATA;
    const timer = manualClock();

    const pending = startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
      timeoutMs: 1_000,
      clock: timer.clock,
    });
    await flush();
    timer.elapse();

    await expect(pending).resolves.toEqual({ status: "playing" });
  });

  it("cancels its timer once the element answered", async () => {
    const target = fakeElement();
    const timer = manualClock();

    await startPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
      clock: timer.clock,
    });

    expect(timer.cancelled).toHaveBeenCalledTimes(1);
  });
});

describe("startFreshPlayback", () => {
  it("plays a source that was assigned one line ago", async () => {
    // `media.src = url; media.load()` leaves `readyState` at HAVE_NOTHING, so
    // the ordinary start — `playTrack`, the slow `advance`, `previous`, every
    // repair reload — is exactly this element. Refusing it as "unloaded" is what
    // left every normal start silent.
    const target = fakeElement({ readyState: HAVE_NOTHING });

    const outcome = await startFreshPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(target.play).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({ status: "playing" });
  });

  it("still refuses a fresh element with no source or an error", async () => {
    const empty = fakeElement({ readyState: HAVE_NOTHING, src: "" });
    const broken = fakeElement({ readyState: HAVE_NOTHING, error: { code: 4 } });

    await expect(
      startFreshPlayback(empty.element, { expiresAt: EXPIRES_AT, now: NOW }),
    ).resolves.toEqual({ status: "unusable", problem: "no-src" });
    await expect(
      startFreshPlayback(broken.element, { expiresAt: EXPIRES_AT, now: NOW }),
    ).resolves.toEqual({ status: "unusable", problem: "error" });
    expect(empty.play).not.toHaveBeenCalled();
    expect(broken.play).not.toHaveBeenCalled();
  });

  it("still refuses a fresh element whose token expired", async () => {
    const target = fakeElement({ readyState: HAVE_NOTHING });

    const outcome = await startFreshPlayback(target.element, {
      expiresAt: NOW,
      now: NOW,
    });

    expect(outcome).toEqual({ status: "unusable", problem: "expired" });
    expect(target.play).not.toHaveBeenCalled();
  });

  it("watches a freshly loaded element the same way as any other start", async () => {
    // A `play()` that resolves while the element stays silent.
    const target = fakeElement({
      readyState: HAVE_NOTHING,
      play: () => Promise.resolve(),
    });

    const outcome = await startFreshPlayback(target.element, {
      expiresAt: EXPIRES_AT,
      now: NOW,
    });

    expect(outcome).toEqual({ status: "stalled" });
  });
});

describe("repairFor", () => {
  const pressed = { repairs: 1, reloads: 0 };
  const reloaded = { repairs: 1, reloads: 1 };

  it("repairs nothing when playback really started", () => {
    expect(repairFor({ status: "playing" }, freshRepairBudget())).toBe("none");
  });

  it("reloads an unusable source once", () => {
    const unusable: PlayOutcome = { status: "unusable", problem: "expired" };
    expect(repairFor(unusable, freshRepairBudget())).toBe("reload");
  });

  it("reloads after a rejected play() once", () => {
    const rejected: PlayOutcome = { status: "rejected", error: new Error("x") };
    expect(repairFor(rejected, freshRepairBudget())).toBe("reload");
  });

  it("gives up instead of reloading a second time", () => {
    // The loop the reviewer found: reload -> fail -> reload, minting a media
    // token per iteration. One reload per failure, then the player stays paused
    // until the user asks again.
    const unusable: PlayOutcome = { status: "unusable", problem: "error" };
    expect(reloaded.reloads).toBe(MAX_RELOADS);
    expect(repairFor(unusable, reloaded)).toBe("give-up");
    expect(repairFor({ status: "rejected", error: new Error("y") }, reloaded)).toBe(
      "give-up",
    );
  });

  it("re-presses play on a stalled element before paying for a source", () => {
    // A silent, loaded element usually starts on a second press; reloading it
    // first would throw away the buffered source.
    expect(repairFor({ status: "stalled" }, freshRepairBudget())).toBe("resume");
  });

  it("reloads a stalled element once a press was already spent", () => {
    expect(repairFor({ status: "stalled" }, pressed)).toBe("reload");
  });

  it("stops after a bounded number of repairs", () => {
    const stalled: PlayOutcome = { status: "stalled" };
    expect(repairFor(stalled, { repairs: MAX_REPAIRS, reloads: 0 })).toBe("give-up");
    expect(repairFor(stalled, { repairs: MAX_REPAIRS, reloads: MAX_RELOADS })).toBe(
      "give-up",
    );
  });

  it("terminates for every outcome once the budget is spent", () => {
    // Walk the loop the provider performs: every repair spends budget, so a
    // source that never starts ends in "give-up" and never reloads twice.
    const outcomes: PlayOutcome[] = [
      { status: "stalled" },
      { status: "rejected", error: new Error("z") },
      { status: "unusable", problem: "unloaded" },
    ];
    for (const outcome of outcomes) {
      let repairs = 0;
      let reloads = 0;
      const seen: string[] = [];
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const repair = repairFor(outcome, { repairs, reloads });
        seen.push(repair);
        if (repair === "none" || repair === "give-up") break;
        repairs += 1;
        if (repair === "reload") reloads += 1;
      }
      expect(seen[seen.length - 1]).toBe("give-up");
      expect(reloads).toBeLessThanOrEqual(MAX_RELOADS);
      expect(seen.length).toBeLessThanOrEqual(MAX_REPAIRS + 1);
    }
  });
});

describe("recoveryFor", () => {
  it("never restarts audio the user asked to stop", () => {
    // A pause that arrives while `play()` is pending: the repair must not undo
    // it, whether the element stalled or the source went bad.
    expect(recoveryFor({ status: "stalled" }, freshRepairBudget(), "paused")).toBe(
      "none",
    );
    expect(
      recoveryFor(
        { status: "unusable", problem: "expired" },
        freshRepairBudget(),
        "paused",
      ),
    ).toBe("none");
    expect(
      recoveryFor(
        { status: "rejected", error: new Error("NotAllowed") },
        freshRepairBudget(),
        "paused",
      ),
    ).toBe("none");
  });

  it("repairs a start the user still wants", () => {
    expect(recoveryFor({ status: "stalled" }, freshRepairBudget(), "playing")).toBe(
      "resume",
    );
    expect(
      recoveryFor(
        { status: "unusable", problem: "error" },
        freshRepairBudget(),
        "playing",
      ),
    ).toBe("reload");
  });

  it("stays quiet once the budget is spent", () => {
    const spent = { repairs: MAX_REPAIRS, reloads: MAX_RELOADS };
    expect(recoveryFor({ status: "stalled" }, spent, "playing")).toBe("give-up");
    expect(
      recoveryFor({ status: "unusable", problem: "expired" }, spent, "playing"),
    ).toBe("give-up");
  });

  it("publishes nothing more when the start really worked", () => {
    expect(recoveryFor({ status: "playing" }, freshRepairBudget(), "playing")).toBe(
      "none",
    );
  });
});

describe("reconcilePlayback", () => {
  it("keeps a healthy, audible element playing without reloading it", () => {
    const target = fakeElement({
      paused: false,
      readyState: HAVE_CURRENT_DATA,
      currentTime: 42,
    });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "playing",
      expiresAt: EXPIRES_AT,
      position: 42,
      now: NOW,
    });

    expect(decision).toEqual({ playing: true, repair: "none", position: 42 });
  });

  it("reloads a frozen-away element at the position the user saw", () => {
    // Back from a frozen page: no src (the token was dropped), currentTime 0.
    const target = fakeElement({ src: "", currentTime: 0, paused: true });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "playing",
      expiresAt: EXPIRES_AT,
      position: 137,
      now: NOW,
    });

    expect(decision.playing).toBe(false);
    expect(decision.repair).toBe("reload");
    // Not 0: the user was at 2:17 and must come back at 2:17.
    expect(decision.position).toBe(137);
  });

  it("reloads when the token expired while the page was frozen", () => {
    const target = fakeElement({ paused: false, readyState: HAVE_CURRENT_DATA, currentTime: 12 });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "playing",
      expiresAt: NOW - 1,
      position: 130,
      now: NOW,
    });

    // The element still claims to be playing a URL that cannot load again.
    expect(decision.playing).toBe(false);
    expect(decision.repair).toBe("reload");
    expect(decision.position).toBe(130);
  });

  it("reloads an element that came back with an error", () => {
    const target = fakeElement({ error: { code: 3 }, currentTime: 88 });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "playing",
      expiresAt: EXPIRES_AT,
      position: 88,
      now: NOW,
    });

    expect(decision.repair).toBe("reload");
    expect(decision.position).toBe(88);
  });

  it("reloads instead of nothing when no element survived at all", () => {
    const decision = reconcilePlayback({
      element: null,
      intent: "playing",
      expiresAt: 0,
      position: 61,
      now: NOW,
    });

    expect(decision).toEqual({ playing: false, repair: "reload", position: 61 });
  });

  it("re-presses play on a healthy element the OS paused", () => {
    const target = fakeElement({ paused: true, currentTime: 61 });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "playing",
      expiresAt: EXPIRES_AT,
      position: 61,
      now: NOW,
    });

    expect(decision).toEqual({ playing: false, repair: "resume", position: 61 });
  });

  it("does not resume anything when the user had paused", () => {
    const target = fakeElement({ paused: true, readyState: HAVE_NOTHING, currentTime: 5 });

    const decision = reconcilePlayback({
      element: target.element,
      intent: "paused",
      expiresAt: 0,
      position: 5,
      now: NOW,
    });

    expect(decision).toEqual({ playing: false, repair: "none", position: 5 });
  });
});
