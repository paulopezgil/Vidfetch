import { describe, expect, it } from "vitest";
import {
  offlineBatch,
  offlineBatchTargets,
  type OfflineBatchItem,
} from "./batch";

function item(overrides: Partial<OfflineBatchItem> = {}): OfflineBatchItem {
  return { assetId: "asset-1", title: "Song", kind: "audio", ...overrides };
}

describe("offlineBatch", () => {
  it("counts every asset of the collection once", () => {
    const plan = offlineBatch(
      [item({ assetId: "a" }), item({ assetId: "b" })],
      new Set(),
    );

    expect(plan).toEqual({ total: 2, saved: 0, pending: 2 });
  });

  it("ignores rows that have no asset yet", () => {
    // A song the server has not downloaded has nothing to cache.
    const plan = offlineBatch(
      [item({ assetId: null }), item({ assetId: "" }), item({ assetId: "a" })],
      new Set(),
    );

    expect(plan.total).toBe(1);
  });

  it("counts one asset listed twice only once", () => {
    const plan = offlineBatch(
      [item({ assetId: "a" }), item({ assetId: "a" })],
      new Set(),
    );

    expect(plan).toEqual({ total: 1, saved: 0, pending: 1 });
  });

  it("reports what is already saved and what is still pending", () => {
    const plan = offlineBatch(
      [item({ assetId: "a" }), item({ assetId: "b" }), item({ assetId: "c" })],
      new Set(["a", "c"]),
    );

    expect(plan).toEqual({ total: 3, saved: 2, pending: 1 });
  });

  it("counts nothing for an empty collection", () => {
    expect(offlineBatch([], new Set())).toEqual({
      total: 0,
      saved: 0,
      pending: 0,
    });
  });
});

describe("offlineBatchTargets", () => {
  it("returns the pending rows in collection order, one per asset", () => {
    const first = item({ assetId: "a", title: "First" });
    const targets = offlineBatchTargets(
      [
        first,
        item({ assetId: "b", title: "Second" }),
        item({ assetId: "a", title: "First again" }),
        item({ assetId: "saved", title: "Already here" }),
      ],
      new Set(["saved"]),
    );

    expect(targets.map((target) => target.title)).toEqual(["First", "Second"]);
  });

  it("returns nothing when everything is already saved", () => {
    expect(
      offlineBatchTargets([item({ assetId: "a" })], new Set(["a"])),
    ).toEqual([]);
  });
});
