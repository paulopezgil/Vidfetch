import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { PlaylistItemV2 } from "../types/v2";
import { translate } from "../i18n";
import PlaylistJobItems from "./PlaylistJobItems";

function makeItem(overrides: Partial<PlaylistItemV2> = {}): PlaylistItemV2 {
  return {
    id: "item-1",
    playlist_id: "pl-1",
    position: 1,
    canonical_id: "youtube:vid1",
    source_url: "https://example.test/watch?v=1",
    title: "First song",
    duration_seconds: 200,
    asset_id: "asset-1",
    job_id: "job-1",
    status: "ready",
    error: "",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function render(
  items: PlaylistItemV2[],
  props: Record<string, unknown> = {},
): string {
  return renderToStaticMarkup(
    <PlaylistJobItems playlistId="pl-1" initialItems={items} {...props} />,
  );
}

describe("PlaylistJobItems", () => {
  it("lists each item with its position, title and state", () => {
    const markup = render([
      makeItem({ id: "a", position: 1, title: "First song" }),
      makeItem({ id: "b", position: 2, title: "Second song", status: "failed" }),
    ]);

    expect(markup).toContain("First song");
    expect(markup).toContain("Second song");
    expect(markup).toContain(">1<");
    expect(markup).toContain(">2<");
  });

  it("offers a retry only on the items that failed", () => {
    // #49: one failed song of a playlist can be retried from the download card.
    const markup = render(
      [
        makeItem({ id: "a", title: "First song", status: "ready" }),
        makeItem({ id: "b", title: "Second song", status: "failed" }),
      ],
      { onRetryItem: () => {} },
    );

    expect(markup).toContain(
      translate("job.retryItemAria", { title: "Second song" }),
    );
    expect(markup).not.toContain(
      translate("job.retryItemAria", { title: "First song" }),
    );
  });

  it("renders no retry when the page offers none", () => {
    const markup = render([makeItem({ status: "failed" })]);

    expect(markup).not.toContain(
      translate("job.retryItemAria", { title: "First song" }),
    );
  });

  it("says so when the playlist has no items", () => {
    expect(render([])).toContain(translate("job.itemsEmpty"));
  });
});
