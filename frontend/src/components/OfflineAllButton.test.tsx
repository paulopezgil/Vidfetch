import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { translate } from "../i18n";
import type { OfflineBatchItem } from "../offline/batch";
import OfflineAllButton from "./OfflineAllButton";

function makeItem(overrides: Partial<OfflineBatchItem> = {}): OfflineBatchItem {
  return { assetId: "asset-1", title: "Song", kind: "audio", ...overrides };
}

function render(
  items: OfflineBatchItem[],
  saved: string[] = [],
): string {
  return renderToStaticMarkup(
    <OfflineAllButton items={items} savedAssets={new Set(saved)} />,
  );
}

describe("OfflineAllButton", () => {
  it("offers the action for a collection nothing was cached from", () => {
    const markup = render([makeItem({ assetId: "a" }), makeItem({ assetId: "b" })]);

    expect(markup).toContain(translate("offline.allAction"));
  });

  it("shows the tally once part of the collection is cached", () => {
    const markup = render(
      [makeItem({ assetId: "a" }), makeItem({ assetId: "b" })],
      ["a"],
    );

    expect(markup).toContain(
      translate("offline.allPartial", { saved: 1, total: 2 }),
    );
    expect(markup).not.toContain(translate("offline.allAction"));
  });

  it("reads as done, not as a button, when every item is cached", () => {
    const markup = render([makeItem({ assetId: "a" })], ["a"]);

    expect(markup).toContain(translate("offline.allDone"));
    // A status, not an action: nothing left to press.
    expect(markup).toContain('role="status"');
    expect(markup).not.toContain("<button");
  });

  it("stays out of the way when the collection has nothing to cache", () => {
    expect(render([makeItem({ assetId: null })])).toBe("");
  });

  it("names the pending count for assistive technology", () => {
    const markup = render(
      [makeItem({ assetId: "a" }), makeItem({ assetId: "b" })],
      ["a"],
    );

    expect(markup).toContain(
      `aria-label="${translate("offline.allAria", { count: 1 })}"`,
    );
  });
});
