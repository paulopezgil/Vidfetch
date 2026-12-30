import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { SearchResult } from "../types/v2";
import { useYouTubeSearch, type YouTubeSearch } from "./useYouTubeSearch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function result(title: string): SearchResult {
  return {
    video_id: "abc12345678",
    canonical_id: "youtube:abc12345678",
    title,
    channel: "A channel",
    duration_seconds: 322,
    thumbnail_url: null,
    webpage_url: "https://www.youtube.com/watch?v=abc12345678",
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

type SearchFn = (query: string) => Promise<SearchResult[]>;

let latest: YouTubeSearch;
let renderer: ReactTestRenderer | null = null;

function Probe({
  input,
  searchFn,
  onQueryChange,
}: {
  input: string;
  searchFn: SearchFn;
  onQueryChange?: (query: string) => void;
}) {
  latest = useYouTubeSearch(input, { searchFn, onQueryChange });
  return null;
}

async function mount(
  input: string,
  searchFn: SearchFn,
  onQueryChange?: (query: string) => void,
): Promise<void> {
  await act(async () => {
    renderer = create(
      <Probe input={input} searchFn={searchFn} onQueryChange={onQueryChange} />,
    );
  });
}

async function type(
  input: string,
  searchFn: SearchFn,
  onQueryChange?: (query: string) => void,
): Promise<void> {
  await act(async () => {
    renderer?.update(
      <Probe input={input} searchFn={searchFn} onQueryChange={onQueryChange} />,
    );
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  renderer?.unmount();
  renderer = null;
  vi.useRealTimers();
});

describe("useYouTubeSearch", () => {
  it("waits for the debounce before searching", async () => {
    const searchFn = vi.fn(async () => [result("A")]);
    await mount("daft", searchFn);

    expect(searchFn).not.toHaveBeenCalled();
    await advance(499);
    expect(searchFn).not.toHaveBeenCalled();
    await advance(1);
    expect(searchFn).toHaveBeenCalledTimes(1);
    expect(searchFn).toHaveBeenCalledWith("daft");
    expect(latest.state.status).toBe("results");
  });

  it("submit runs now and the pending debounce does not double-run", async () => {
    const searchFn = vi.fn(async () => [result("A")]);
    await mount("daft punk", searchFn);
    await advance(400); // debounce still pending

    await act(async () => {
      latest.submit();
    });
    expect(searchFn).toHaveBeenCalledTimes(1);

    await advance(1000); // the old timer fires; the guard must skip it
    expect(searchFn).toHaveBeenCalledTimes(1);
  });

  it("restarts the run when an edit normalizes to the same query", async () => {
    // Regression: a trailing space used to invalidate the in-flight run while
    // the debounce guard skipped the re-run, leaving the UI in loading forever.
    const first = deferred<SearchResult[]>();
    const searchFn = vi
      .fn<SearchFn>()
      .mockImplementationOnce(() => first.promise)
      .mockImplementation(() => Promise.resolve([result("B")]));
    await mount("daft punk", searchFn);
    await act(async () => {
      latest.submit();
    });
    expect(searchFn).toHaveBeenCalledTimes(1);

    await type("daft punk ", searchFn); // same normalized query
    await advance(500);
    expect(searchFn).toHaveBeenCalledTimes(2);
    expect(latest.state.status).toBe("results");
    expect(latest.state.items.map((item) => item.title)).toEqual(["B"]);

    // The stale first run must not overwrite the newer one.
    await act(async () => {
      first.resolve([result("A")]);
    });
    expect(latest.state.items.map((item) => item.title)).toEqual(["B"]);
  });

  it("a slow answer cannot overwrite a newer search", async () => {
    const slow = deferred<SearchResult[]>();
    const searchFn = vi
      .fn<SearchFn>()
      .mockImplementationOnce(() => slow.promise)
      .mockImplementation(() => Promise.resolve([result("new")]));
    await mount("old query", searchFn);
    await advance(500); // run 1 in flight, still waiting

    await type("new query", searchFn);
    await advance(500); // run 2 completes
    expect(latest.state.items.map((item) => item.title)).toEqual(["new"]);

    await act(async () => {
      slow.resolve([result("old")]);
    });
    expect(latest.state.items.map((item) => item.title)).toEqual(["new"]);
    expect(latest.state.query).toBe("new query");
  });

  it("gives up quietly after five attempts and retry starts over", async () => {
    const searchFn = vi.fn(async (): Promise<SearchResult[]> => {
      throw new Error("boom");
    });
    await mount("daft", searchFn);

    await advance(500); // attempt 1 fails, first pause starts
    expect(latest.state.status).toBe("loading");
    await advance(2000); // attempt 2
    await advance(4000); // attempt 3
    await advance(8000); // attempt 4
    expect(latest.state.status).toBe("loading");
    await advance(15000); // attempt 5 fails -> gaveUp

    expect(searchFn).toHaveBeenCalledTimes(5);
    expect(latest.state.status).toBe("gaveUp");

    await act(async () => {
      latest.retry();
    });
    expect(latest.state.status).toBe("loading");
    expect(searchFn).toHaveBeenCalledTimes(6);
  });

  it("unmounting mid-retry stops the run silently", async () => {
    const searchFn = vi.fn(async (): Promise<SearchResult[]> => {
      throw new Error("boom");
    });
    await mount("daft", searchFn);
    await advance(500); // attempt 1 failed, pause in progress

    await act(async () => {
      renderer?.unmount();
    });
    renderer = null;
    await advance(60000);

    expect(searchFn).toHaveBeenCalledTimes(1);
  });

  it("treats a pasted link as no search and clears the query mirror", async () => {
    const searchFn = vi.fn(async () => [result("A")]);
    const onQueryChange = vi.fn();
    await mount("daft", searchFn, onQueryChange);
    await advance(500);
    expect(searchFn).toHaveBeenCalledTimes(1);
    expect(onQueryChange).toHaveBeenLastCalledWith("daft");

    await type(
      "https://www.youtube.com/watch?v=abc12345678",
      searchFn,
      onQueryChange,
    );
    await advance(1000);

    expect(searchFn).toHaveBeenCalledTimes(1);
    expect(latest.state.status).toBe("idle");
    expect(onQueryChange).toHaveBeenLastCalledWith("");
  });

  it("ignores one-character input", async () => {
    const searchFn = vi.fn(async () => [result("A")]);
    await mount("d", searchFn);
    await advance(2000);

    expect(searchFn).not.toHaveBeenCalled();
    expect(latest.state.status).toBe("idle");
  });
});
