import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { translate } from "../i18n";
import type { DownloadJob, SearchResult } from "../types/v2";
import type { SearchState } from "../lib/search";
import SearchResults from "./SearchResults";

function result(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    video_id: "abc12345678",
    canonical_id: "youtube:abc12345678",
    title: "A song",
    channel: "A channel",
    duration_seconds: 322,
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
    source_url: "https://youtu.be/abc12345678",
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

function render(
  state: SearchState,
  jobs: readonly DownloadJob[] = [],
): string {
  return renderToStaticMarkup(
    <SearchResults
      state={state}
      jobs={jobs}
      onOpen={() => {}}
      onPreview={() => {}}
      onRetry={() => {}}
    />,
  );
}


/** React escapes text in SSR markup; compare like with like. */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/'/g, "&#x27;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

describe("SearchResults", () => {
  it("renders nothing while idle", () => {
    expect(
      render({ status: "idle", query: "", items: [], attempt: 0 }),
    ).toBe("");
  });

  it("shows skeletons and no error text while the first search loads", () => {
    const markup = render({
      status: "loading",
      query: "daft punk",
      items: [],
      attempt: 1,
    });

    expect(markup.match(/animate-pulse/g)).toHaveLength(3);
    expect(markup).not.toContain(esc(translate("search.gaveUp")));
    // The live region exists but announces nothing mid-search.
    expect(markup).toContain('aria-live="polite"');
  });

  it("keeps previous results visible while a new query loads", () => {
    const markup = render({
      status: "loading",
      query: "new",
      items: [result()],
      attempt: 1,
    });

    expect(markup).toContain("A song");
    expect(markup).toContain(esc(translate("search.loading")));
  });

  it("puts the result count and query in the live region (markup-level check)", () => {
    const markup = render({
      status: "results",
      query: "daft punk",
      items: [result(), result({ video_id: "zzz", title: "Another" })],
      attempt: 0,
    });

    // SSR markup cannot verify announcement timing; it pins that the live
    // region carries the count and the query, so different queries produce
    // different text.
    expect(markup).toContain(
      esc(`${translate("search.resultCount", { count: 2 })} «daft punk»`),
    );
    expect(markup).toContain("A song");
    expect(markup).toContain("Another");
  });

  it("uses the singular copy for one result", () => {
    const markup = render({
      status: "results",
      query: "q",
      items: [result()],
      attempt: 0,
    });

    expect(markup).toContain(translate("search.resultCountOne"));
  });

  it("marks a result whose video is already downloading", () => {
    const markup = render(
      {
        status: "results",
        query: "q",
        items: [result()],
        attempt: 0,
      },
      [job()],
    );

    expect(markup).toContain(esc(translate("search.alreadyDownloading")));
  });

  it("degrades per field: no title, no duration, no thumbnail", () => {
    const markup = render({
      status: "results",
      query: "q",
      items: [
        result({
          title: "",
          channel: null,
          duration_seconds: null,
          thumbnail_url: null,
        }),
      ],
      attempt: 0,
    });

    expect(markup).toContain(esc(translate("search.untitled")));
    expect(markup).not.toContain("·");
  });

  it("shows the no-results message with the paste hint", () => {
    const markup = render({
      status: "empty",
      query: "daft punk",
      items: [],
      attempt: 0,
    });

    expect(markup).toContain(
      esc(translate("search.empty", { query: "daft punk" })),
    );
    expect(markup).toContain(esc(translate("search.emptyHint")));
  });

  it("shows the single calm message and a retry button after giving up", () => {
    const markup = render({
      status: "gaveUp",
      query: "daft punk",
      items: [],
      attempt: 5,
    });

    expect(markup).toContain(esc(translate("search.gaveUp")));
    expect(markup).toContain(esc(translate("search.retry")));
    expect(markup).toContain("<button");
    // The failure is announced in the live region too, not only shown.
    expect(markup).toContain('aria-live="polite"');
    const liveRegion = markup.match(
      /<p aria-live="polite"[^>]*>([^<]*)<\/p>/,
    );
    expect(liveRegion?.[1]).toContain("YouTube");
  });
});
