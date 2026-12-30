import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { translate } from "../i18n";
import type { OfflineBatchItem } from "../offline/batch";
import OfflineAllButton from "./OfflineAllButton";

function makeItem(overrides: Partial<OfflineBatchItem> = {}): OfflineBatchItem {
  return { assetId: "asset-1", title: "Song", kind: "audio", ...overrides };
}

function render(items: OfflineBatchItem[], saved: string[] = []): string {
  return renderToStaticMarkup(
    <OfflineAllButton items={items} savedAssets={new Set(saved)} />,
  );
}

describe("OfflineAllButton", () => {
  it("offers the action for a collection nothing was cached from", () => {
    const markup = render([
      makeItem({ assetId: "a" }),
      makeItem({ assetId: "b" }),
    ]);

    expect(markup).toContain(translate("offline.allAction"));
    // An enabled button: there is work to do. (The class list mentions
    // `disabled:...` utilities, so assert on the attribute itself.)
    expect(markup).toContain("<button");
    expect(markup).not.toContain('aria-disabled="true"');
    expect(markup).not.toContain('disabled=""');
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

  it("reads as available offline when every item is cached", () => {
    const markup = render([makeItem({ assetId: "a" })], ["a"]);

    expect(markup).toContain(translate("offline.available"));
    // A status, not an action: the control cannot be pressed again.
    expect(markup).toContain('disabled=""');
  });

  it("does not claim the collection is offline while songs are undownloaded", () => {
    // One song cached, two never downloaded: "available offline" would lie.
    const markup = render(
      [
        makeItem({ assetId: "a" }),
        makeItem({ assetId: null }),
        makeItem({ assetId: null }),
      ],
      ["a"],
    );

    expect(markup).not.toContain(translate("offline.available"));
    expect(markup).toContain(
      translate("offline.allMissingMany", { count: 2 }),
    );
  });

  it("stays out of the way when nothing in the collection is downloaded", () => {
    expect(render([makeItem({ assetId: null })])).toBe("");
  });

  it("names itself from its visible text, with no overriding label", () => {
    const markup = render([makeItem({ assetId: "a" })]);

    // A screen reader hears the same words the user sees.
    expect(markup).not.toContain("aria-label");
  });
});
