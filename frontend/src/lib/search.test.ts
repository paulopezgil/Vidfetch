import { describe, expect, it } from "vitest";
import type { DownloadJob, SearchResult } from "../types/v2";
import {
  MAX_SEARCH_ATTEMPTS,
  SEARCH_RETRY_DELAYS_MS,
  initialSearchState,
  isHttpUrl,
  isSearchableQuery,
  matchingJobForResult,
  normalizeSearchQuery,
  runSearchWithRetries,
  searchInputKind,
  searchReducer,
  videoIdFromUrl,
  type SearchAction,
  type SearchState,
} from "./search";

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    video_id: "abc12345678",
    canonical_id: "youtube:abc12345678",
    title: "A song",
    channel: "A channel",
    duration_seconds: 200,
    thumbnail_url: "https://i.ytimg.com/vi/abc12345678/hqdefault.jpg",
    webpage_url: "https://www.youtube.com/watch?v=abc12345678",
    ...overrides,
  };
}

function job(overrides: Partial<DownloadJob> = {}): DownloadJob {
  return {
    id: "job-1",
    user_id: "user-1",
    asset_id: null,
    playlist_id: null,
    kind: "video",
    source_url: "https://www.youtube.com/watch?v=abc12345678",
    title: "A song",
    options_hash: "hash",
    format_selector: "best",
    status: "downloading",
    progress: 0.4,
    downloaded_bytes: 0,
    total_bytes: 0,
    speed: 0,
    eta_seconds: null,
    error: "",
    attempts: 1,
    cancel_requested: false,
    item_index: 0,
    item_count: 0,
    current_item_title: "",
    current_item_progress: 0,
    ready_item_count: 0,
    failed_item_count: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    started_at: null,
    completed_at: null,
    ...overrides,
  };
}

function reduce(state: SearchState, actions: SearchAction[]): SearchState {
  return actions.reduce(searchReducer, state);
}

describe("searchInputKind", () => {
  it("treats blank input as empty", () => {
    expect(searchInputKind("")).toBe("empty");
    expect(searchInputKind("   ")).toBe("empty");
  });

  it("treats http(s) URLs as links, whatever the host", () => {
    expect(searchInputKind("https://www.youtube.com/watch?v=abc12345678")).toBe("link");
    expect(searchInputKind("http://example.com/x")).toBe("link");
  });

  it("treats anything else as a search", () => {
    expect(searchInputKind("lofi hip hop")).toBe("search");
    expect(searchInputKind("youtu.be/abc12345678")).toBe("search");
  });
});

describe("isHttpUrl", () => {
  it("accepts only http and https", () => {
    expect(isHttpUrl("https://a.b/c")).toBe(true);
    expect(isHttpUrl("http://a.b")).toBe(true);
    expect(isHttpUrl("ftp://a.b")).toBe(false);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("not a url")).toBe(false);
  });
});

describe("isSearchableQuery", () => {
  it("requires at least two characters and no link", () => {
    expect(isSearchableQuery("a")).toBe(false);
    expect(isSearchableQuery("ab")).toBe(true);
    expect(isSearchableQuery("  ab  ")).toBe(true);
    expect(isSearchableQuery("https://www.youtube.com/watch?v=abc12345678")).toBe(false);
  });
});

describe("normalizeSearchQuery", () => {
  it("trims and collapses inner whitespace", () => {
    expect(normalizeSearchQuery("  lofi   hip\t hop ")).toBe("lofi hip hop");
  });
});

describe("searchReducer", () => {
  it("starts a run and keeps previous results visible while loading", () => {
    const withItems: SearchState = {
      status: "results",
      query: "old",
      items: [result()],
      attempt: 0,
    };
    const next = searchReducer(withItems, { type: "started", query: "new" });
    expect(next.status).toBe("loading");
    expect(next.query).toBe("new");
    expect(next.attempt).toBe(1);
    expect(next.items).toHaveLength(1);
  });

  it("moves to results or empty depending on the payload", () => {
    const loading = searchReducer(initialSearchState, {
      type: "started",
      query: "q",
    });
    const found = searchReducer(loading, {
      type: "succeeded",
      query: "q",
      items: [result()],
    });
    expect(found.status).toBe("results");
    expect(found.attempt).toBe(0);
    const none = searchReducer(loading, {
      type: "succeeded",
      query: "q",
      items: [],
    });
    expect(none.status).toBe("empty");
  });

  it("gives up only after the last attempt has failed", () => {
    let state = searchReducer(initialSearchState, { type: "started", query: "q" });
    for (let attempt = 1; attempt < MAX_SEARCH_ATTEMPTS; attempt += 1) {
      state = searchReducer(state, { type: "failed", query: "q" });
      expect(state.status).toBe("loading");
      state = searchReducer(state, { type: "attempt", query: "q" });
    }
    state = searchReducer(state, { type: "failed", query: "q" });
    expect(state.status).toBe("gaveUp");
  });

  it("ignores actions that belong to an older query", () => {
    const state = reduce(initialSearchState, [
      { type: "started", query: "new" },
      { type: "started", query: "newer" },
    ]);
    const after = reduce(state, [
      { type: "succeeded", query: "new", items: [result()] },
      { type: "failed", query: "new" },
      { type: "attempt", query: "new" },
    ]);
    expect(after).toBe(state);
    expect(after.query).toBe("newer");
    expect(after.status).toBe("loading");
  });

  it("resets everything when the input stops being a search", () => {
    const state = reduce(initialSearchState, [
      { type: "started", query: "q" },
      { type: "succeeded", query: "q", items: [result()] },
    ]);
    expect(searchReducer(state, { type: "reset" })).toEqual(initialSearchState);
  });
});

describe("runSearchWithRetries", () => {
  function harness() {
    const events: string[] = [];
    const sleeps: number[] = [];
    const callbacks = {
      onAttempt: (attempt: number) => events.push(`attempt:${attempt}`),
      onSuccess: (items: SearchResult[]) =>
        events.push(`success:${items.length}`),
      onGiveUp: () => events.push("gaveUp"),
      shouldStop: () => false,
      sleep: async (ms: number) => {
        sleeps.push(ms);
      },
    };
    return { events, sleeps, callbacks };
  }

  it("reports success on the first attempt without sleeping", async () => {
    const { events, sleeps, callbacks } = harness();
    await runSearchWithRetries("q", async () => [result()], callbacks);
    expect(events).toEqual(["attempt:1", "success:1"]);
    expect(sleeps).toEqual([]);
  });

  it("retries with growing pauses and then gives up quietly", async () => {
    let calls = 0;
    const { events, sleeps, callbacks } = harness();
    await runSearchWithRetries(
      "q",
      async () => {
        calls += 1;
        throw new Error("boom");
      },
      callbacks,
    );
    expect(calls).toBe(MAX_SEARCH_ATTEMPTS);
    expect(events.filter((e) => e.startsWith("attempt:"))).toHaveLength(
      MAX_SEARCH_ATTEMPTS,
    );
    expect(events[events.length - 1]).toBe("gaveUp");
    expect(events.some((e) => e.startsWith("success"))).toBe(false);
    expect(sleeps).toEqual([...SEARCH_RETRY_DELAYS_MS]);
  });

  it("succeeds on a later attempt after earlier failures", async () => {
    let calls = 0;
    const { events, callbacks } = harness();
    await runSearchWithRetries(
      "q",
      async () => {
        calls += 1;
        if (calls < 3) throw new Error("boom");
        return [result()];
      },
      callbacks,
    );
    expect(events).toEqual(["attempt:1", "attempt:2", "attempt:3", "success:1"]);
  });

  it("stops silently when the run becomes stale", async () => {
    let stopped = false;
    const events: string[] = [];
    await runSearchWithRetries(
      "q",
      async () => {
        throw new Error("boom");
      },
      {
        onAttempt: (attempt) => events.push(`attempt:${attempt}`),
        onSuccess: () => events.push("success"),
        onGiveUp: () => events.push("gaveUp"),
        shouldStop: () => stopped,
        sleep: async () => {
          stopped = true;
        },
      },
    );
    expect(events).toEqual(["attempt:1"]);
  });
});

describe("videoIdFromUrl", () => {
  it("extracts the id from the common YouTube URL shapes", () => {
    expect(videoIdFromUrl("https://www.youtube.com/watch?v=abc12345678")).toBe("abc12345678");
    expect(videoIdFromUrl("https://youtu.be/abc12345678?t=42")).toBe("abc12345678");
    expect(videoIdFromUrl("https://www.youtube.com/shorts/abc12345678")).toBe("abc12345678");
    expect(videoIdFromUrl("https://www.youtube.com/embed/abc12345678")).toBe("abc12345678");
  });

  it("returns null for non-YouTube hosts, non-video URLs and junk", () => {
    expect(videoIdFromUrl("https://www.youtube.com/playlist?list=PL123")).toBeNull();
    // A lookalike URL on another host is not a YouTube video id: vidfetch
    // downloads from many platforms, and the id match must not false-positive.
    expect(videoIdFromUrl("https://example.com/watch?v=abc12345678")).toBeNull();
    expect(videoIdFromUrl("https://evil.example/shorts/abc12345678")).toBeNull();
    expect(videoIdFromUrl("not a url")).toBeNull();
  });
});

describe("matchingJobForResult", () => {
  it("matches a job through a different URL shape of the same video", () => {
    const found = matchingJobForResult(result(), [
      job({ source_url: "https://youtu.be/abc12345678" }),
    ]);
    expect(found?.id).toBe("job-1");
  });

  it("returns null when no job fetches that video", () => {
    expect(
      matchingJobForResult(result(), [
        job({ source_url: "https://www.youtube.com/watch?v=zzzzzzz" }),
      ]),
    ).toBeNull();
    expect(matchingJobForResult(result(), [])).toBeNull();
  });

  it("ignores playlist child jobs", () => {
    expect(
      matchingJobForResult(result(), [
        job({ kind: "playlist_item", source_url: "https://youtu.be/abc12345678" }),
      ]),
    ).toBeNull();
  });
});
