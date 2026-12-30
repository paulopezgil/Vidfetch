import { describe, expect, it } from "vitest";
import {
  offlineBatch,
  offlineBatchTargets,
  runOfflineBatch,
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

    expect(plan).toEqual({ total: 2, saved: 0, pending: 2, missing: 0 });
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

    expect(plan).toEqual({ total: 1, saved: 0, pending: 1, missing: 1 });
  });

  it("reports what is already saved and what is still pending", () => {
    const plan = offlineBatch(
      [item({ assetId: "a" }), item({ assetId: "b" }), item({ assetId: "c" })],
      new Set(["a", "c"]),
    );

    expect(plan).toEqual({ total: 3, saved: 2, pending: 1, missing: 0 });
  });

  it("counts nothing for an empty collection", () => {
    expect(offlineBatch([], new Set())).toEqual({
      total: 0,
      saved: 0,
      pending: 0,
      missing: 0,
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

describe("runOfflineBatch", () => {
  async function run(
    targets: OfflineBatchItem[],
    save: (item: OfflineBatchItem) => Promise<boolean>,
    options: Record<string, unknown> = {},
  ) {
    return runOfflineBatch(targets, save, options);
  }

  function three(): OfflineBatchItem[] {
    return [
      item({ assetId: "a" }),
      item({ assetId: "b" }),
      item({ assetId: "c" }),
    ];
  }

  it("copies every target once and counts the successes", async () => {
    const seen: string[] = [];

    const outcome = await run(three(), async (target) => {
      seen.push(target.assetId ?? "");
      return true;
    });

    expect(seen.sort()).toEqual(["a", "b", "c"]);
    expect(outcome).toEqual({
      saved: 3,
      skipped: 0,
      failed: 0,
      aborted: false,
    });
  });

  it("keeps the copies in flight bounded", async () => {
    let active = 0;
    let peak = 0;

    const outcome = await run(
      three(),
      async () => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 1));
        active -= 1;
        return true;
      },
      { concurrency: 2 },
    );

    expect(peak).toBe(2);
    expect(outcome.saved).toBe(3);
  });

  it("counts a copy the user cancelled as skipped, not as failed", async () => {
    // #48: cancelling from the transfers panel is not an error.
    const outcome = await run(
      three(),
      async (target) => target.assetId !== "b",
      { skipped: (target: OfflineBatchItem) => target.assetId === "b" },
    );

    expect(outcome).toEqual({
      saved: 2,
      skipped: 1,
      failed: 0,
      aborted: false,
    });
  });

  it("stops the run when the device is out of space", async () => {
    // Downloading the rest would only fail after the full body was fetched.
    const seen: string[] = [];

    const outcome = await run(three(), async (target) => {
      seen.push(target.assetId ?? "");
      return target.assetId !== "a";
    }, {
      concurrency: 1,
      abortOn: (target: OfflineBatchItem) => target.assetId === "a",
    });

    expect(seen).toEqual(["a"]);
    expect(outcome).toEqual({
      saved: 0,
      skipped: 0,
      failed: 1,
      aborted: true,
    });
  });

  it("counts a thrown save as a failure instead of aborting the batch", async () => {
    const outcome = await run(three(), async (target) => {
      if (target.assetId === "b") throw new Error("boom");
      return true;
    });

    expect(outcome.saved).toBe(2);
    expect(outcome.failed).toBe(1);
    expect(outcome.aborted).toBe(false);
  });
});
