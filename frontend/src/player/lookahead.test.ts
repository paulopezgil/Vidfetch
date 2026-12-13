import { afterEach, describe, expect, it, vi } from "vitest";
import type { MediaToken, Track } from "../types/v2";
import {
  HAVE_METADATA,
  HAVE_NOTHING,
  type PlayableElement,
} from "./mediaElement";
import {
  canSwap,
  isExpired,
  nextIndex,
  resolveSource,
  shouldPrefetch,
  tokenExpiry,
} from "./lookahead";

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: "track-1",
    asset_id: "asset-1",
    job_id: "job-1",
    canonical_id: "canonical-1",
    title: "Song",
    artist: "Artist",
    album: "Album",
    cover_path: null,
    cover_url: null,
    thumbnail_path: null,
    thumbnail_url: null,
    duration_seconds: 200,
    file_size_bytes: 1024,
    output_ext: "mp3",
    format_selector: "bestaudio",
    playlist_id: null,
    status: "ready",
    downloaded_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeToken(overrides: Partial<MediaToken> = {}): MediaToken {
  return {
    token: "signed",
    url: "/api/media/asset-1?token=signed",
    thumbnail_url: null,
    expires_at: "2026-01-01T00:15:00Z",
    expires_in: 900,
    ...overrides,
  };
}

/** Idle prefetched element, as the swap decision sees it. */
function readyElement(
  overrides: Partial<PlayableElement> = {},
): PlayableElement {
  return {
    src: "https://api.test/api/media/asset-2?token=signed",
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("nextIndex", () => {
  it("walks the play order forward", () => {
    expect(nextIndex([0, 1, 2], 0)).toBe(1);
    expect(nextIndex([0, 1, 2], 1)).toBe(2);
  });

  it("returns null at the end of the queue", () => {
    expect(nextIndex([0, 1, 2], 2)).toBeNull();
  });

  it("follows a shuffled order instead of the queue order", () => {
    // Queue positions 0..2 walked as 2 -> 0 -> 1: the next item after 2 is 0,
    // never `currentIndex + 1`.
    expect(nextIndex([2, 0, 1], 2)).toBe(0);
    expect(nextIndex([2, 0, 1], 0)).toBe(1);
    expect(nextIndex([2, 0, 1], 1)).toBeNull();
  });

  it("returns null when the order does not contain the current index", () => {
    expect(nextIndex([0, 1], 5)).toBeNull();
    expect(nextIndex([], 0)).toBeNull();
  });
});

describe("resolveSource", () => {
  it("prefers the offline copy and never asks for a media token", async () => {
    const blob = new Blob(["audio"], { type: "audio/mpeg" });
    const getOfflineMediaBlob = vi.fn(async () => blob);
    const getMediaToken = vi.fn(async () => makeToken());

    const source = await resolveSource(
      makeTrack({ cover_url: "/api/tracks/track-1/cover.jpg" }),
      { getOfflineMediaBlob, getMediaToken },
    );

    expect(getOfflineMediaBlob).toHaveBeenCalledWith("asset-1");
    expect(getMediaToken).not.toHaveBeenCalled();
    expect(source.isBlob).toBe(true);
    expect(source.url.startsWith("blob:")).toBe(true);
    // A blob URL never expires, so the player never refreshes it mid-play.
    expect(source.expiresAt).toBe(Number.MAX_SAFE_INTEGER);
    expect(source.artworkUrl).toBe("/api/tracks/track-1/cover.jpg");
  });

  it("falls back to a signed token and reports its expiry", async () => {
    const token = makeToken({
      url: "/api/media/asset-1?token=signed",
      thumbnail_url: "/api/media/asset-1/thumb.jpg",
    });
    const getOfflineMediaBlob = vi.fn(async () => null);
    const getMediaToken = vi.fn(async () => token);

    const source = await resolveSource(makeTrack(), {
      getOfflineMediaBlob,
      getMediaToken,
    });

    expect(getMediaToken).toHaveBeenCalledWith("asset-1");
    expect(source.isBlob).toBe(false);
    expect(source.url).toBe("/api/media/asset-1?token=signed");
    expect(source.expiresAt).toBe(Date.parse("2026-01-01T00:15:00Z"));
    expect(source.artworkUrl).toBe("/api/media/asset-1/thumb.jpg");
  });

  it("resolves a relative artwork path through the API base", async () => {
    vi.stubEnv("VITE_API_BASE", "https://api.example.test/api");
    vi.resetModules();
    const fresh = await import("./lookahead");

    const source = await fresh.resolveSource(
      makeTrack({ cover_url: "/api/tracks/track-1/cover.jpg" }),
      {
        getOfflineMediaBlob: async () => null,
        getMediaToken: async () => makeToken({ thumbnail_url: null }),
      },
    );

    expect(source.artworkUrl).toBe(
      "https://api.example.test/api/tracks/track-1/cover.jpg",
    );
    expect(source.url).toBe(
      "https://api.example.test/api/media/asset-1?token=signed",
    );
  });

  it("reports no artwork when the track and the token carry none", async () => {
    const source = await resolveSource(makeTrack(), {
      getOfflineMediaBlob: async () => null,
      getMediaToken: async () => makeToken(),
    });

    expect(source.artworkUrl).toBeNull();
  });
});

describe("tokenExpiry", () => {
  it("reads the absolute expiry from the token", () => {
    expect(tokenExpiry(makeToken({ expires_at: "2026-01-01T00:15:00Z" }))).toBe(
      Date.parse("2026-01-01T00:15:00Z"),
    );
  });

  it("falls back to expires_in when expires_at is malformed", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    expect(
      tokenExpiry(makeToken({ expires_at: "not-a-date", expires_in: 900 })),
    ).toBe(Date.parse("2026-01-01T00:15:00Z"));
  });

  it("treats a token with no usable lifetime as short-lived", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));

    expect(
      tokenExpiry(makeToken({ expires_at: "not-a-date", expires_in: 0 })),
    ).toBe(Date.parse("2026-01-01T00:01:00Z"));
  });
});

describe("isExpired", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");

  it("expires the source 5 s before the token does", () => {
    expect(isExpired(now + 5_000, now)).toBe(true);
    expect(isExpired(now + 5_001, now)).toBe(false);
  });

  it("treats a missing expiry as expired", () => {
    expect(isExpired(0, now)).toBe(true);
  });
});

describe("shouldPrefetch", () => {
  it("starts the prefetch inside the last minute of the track", () => {
    expect(shouldPrefetch(30)).toBe(true);
    expect(shouldPrefetch(60)).toBe(true);
  });

  it("waits while there is more than a minute left", () => {
    expect(shouldPrefetch(61)).toBe(false);
  });

  it("waits when the remaining time is unknown", () => {
    expect(shouldPrefetch(Number.NaN)).toBe(false);
    expect(shouldPrefetch(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("canSwap", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");

  it("swaps a prefetch that covers the target track", () => {
    expect(
      canSwap(
        { index: 1, expiresAt: now + 60_000, element: readyElement() },
        1,
        now,
      ),
    ).toBe(true);
  });

  it("never swaps a prefetch of another track", () => {
    expect(
      canSwap(
        { index: 1, expiresAt: now + 60_000, element: readyElement() },
        2,
        now,
      ),
    ).toBe(false);
  });

  it("never swaps a prefetch whose source is past its expiry margin", () => {
    // The token dies in 5 s: still valid for the API, unusable for a swap.
    expect(
      canSwap(
        { index: 1, expiresAt: now + 5_000, element: readyElement() },
        1,
        now,
      ),
    ).toBe(false);
  });

  it("never swaps a prefetched element that failed to load", () => {
    // The idle element's own `error` event is filtered out as inactive, so the
    // track boundary is the only place this can be noticed.
    expect(
      canSwap(
        {
          index: 1,
          expiresAt: now + 60_000,
          element: readyElement({ error: { code: 4 } }),
        },
        1,
        now,
      ),
    ).toBe(false);
  });

  it("never swaps a prefetched element that never loaded", () => {
    expect(
      canSwap(
        {
          index: 1,
          expiresAt: now + 60_000,
          element: readyElement({ readyState: HAVE_NOTHING }),
        },
        1,
        now,
      ),
    ).toBe(false);
  });

  it("never swaps a prefetched element without a source", () => {
    expect(
      canSwap(
        {
          index: 1,
          expiresAt: now + 60_000,
          element: readyElement({ src: "" }),
        },
        1,
        now,
      ),
    ).toBe(false);
  });

  it("never swaps a prefetch whose element is already gone", () => {
    expect(
      canSwap({ index: 1, expiresAt: now + 60_000, element: null }, 1, now),
    ).toBe(false);
  });

  it("has nothing to swap without a prefetch or a target", () => {
    expect(canSwap(null, 1, now)).toBe(false);
    expect(
      canSwap(
        { index: 1, expiresAt: now + 60_000, element: readyElement() },
        null,
        now,
      ),
    ).toBe(false);
  });
});
