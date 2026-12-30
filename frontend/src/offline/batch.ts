/**
 * Planning for the "make this whole collection available offline" action.
 *
 * Kept free of React and of Cache Storage so the counting rules — what counts
 * as an element, what is already saved, what is still pending — can be tested
 * on their own.
 */

/** One thing a collection can copy to the local media cache. */
export interface OfflineBatchItem {
  /** The asset whose bytes the cache would hold. */
  assetId: string | null | undefined;
  /** Shown in the transfer panel while the copy runs. */
  title?: string;
  kind: "audio" | "video";
}

/** What a run of the action would do. */
export interface OfflineBatchPlan {
  /** Distinct assets that can be cached. */
  total: number;
  /** Of those, the ones the cache already holds. */
  saved: number;
  /** Of those, the ones still to copy. */
  pending: number;
  /**
   * Rows with no asset yet — a song the server has not downloaded. They are
   * not part of `total`, and they are why a collection can never read as fully
   * available offline just because everything downloaded so far is cached.
   */
  missing: number;
}

/**
 * Reduce a collection to the assets worth copying.
 *
 * A collection lists songs, not assets: a playlist can carry the same asset
 * twice, and a row that has not been downloaded yet has no asset at all. Both
 * would otherwise inflate the tally the button shows.
 */
export function offlineBatch(
  items: readonly OfflineBatchItem[],
  saved: ReadonlySet<string>,
): OfflineBatchPlan {
  const assets = new Set<string>();
  for (const item of items) {
    const assetId = (item.assetId ?? "").trim();
    if (assetId) assets.add(assetId);
  }
  let alreadySaved = 0;
  for (const assetId of assets) {
    if (saved.has(assetId)) alreadySaved += 1;
  }
  return {
    total: assets.size,
    saved: alreadySaved,
    pending: assets.size - alreadySaved,
    missing: items.length - assets.size,
  };
}

/**
 * The items a run should copy, one per distinct asset, in collection order.
 *
 * The first appearance of an asset wins so the transfer panel shows the label
 * of the row the user sees first.
 */
export function offlineBatchTargets<T extends OfflineBatchItem>(
  items: readonly T[],
  saved: ReadonlySet<string>,
): T[] {
  const seen = new Set<string>();
  const targets: T[] = [];
  for (const item of items) {
    const assetId = (item.assetId ?? "").trim();
    if (!assetId || saved.has(assetId) || seen.has(assetId)) continue;
    seen.add(assetId);
    targets.push(item);
  }
  return targets;
}

/** How one run of the bulk action ended. */
export interface OfflineBatchOutcome {
  /** Items copied into the cache. */
  saved: number;
  /** Items the user cancelled from the transfers panel. */
  skipped: number;
  /** Items that failed for a reason other than a cancellation. */
  failed: number;
  /** True when the run stopped early because the device is out of space. */
  aborted: boolean;
}

export interface OfflineBatchOptions<T> {
  /** Copies started at once; the transfer queue caps the real concurrency. */
  concurrency?: number;
  /** True when this item's failed copy was a user cancellation, not an error. */
  skipped?: (item: T) => boolean;
  /** True when this failure means the rest cannot succeed (no space left). */
  abortOn?: (item: T) => boolean;
}

/** Copies started at once. The queue runs two transfers; this bounds the work. */
export const OFFLINE_BATCH_CONCURRENCY = 4;

/**
 * Run the bulk copy, reporting what happened to each item.
 *
 * A cancelled copy is not a failure — the user did it on purpose from the
 * transfers panel — and a full disk stops the run instead of making every
 * remaining item download a body it cannot keep.
 */
export async function runOfflineBatch<T extends OfflineBatchItem>(
  targets: readonly T[],
  save: (item: T) => Promise<boolean>,
  options: OfflineBatchOptions<T> = {},
): Promise<OfflineBatchOutcome> {
  const concurrency = Math.max(
    1,
    Math.min(targets.length || 1, options.concurrency ?? OFFLINE_BATCH_CONCURRENCY),
  );
  const outcome: OfflineBatchOutcome = {
    saved: 0,
    skipped: 0,
    failed: 0,
    aborted: false,
  };
  let cursor = 0;

  async function worker(): Promise<void> {
    while (!outcome.aborted) {
      const index = cursor;
      cursor += 1;
      const target = targets[index];
      if (target === undefined) return;

      let ok = false;
      try {
        ok = await save(target);
      } catch {
        ok = false;
      }
      if (ok) {
        outcome.saved += 1;
        continue;
      }
      if (options.skipped?.(target)) {
        outcome.skipped += 1;
        continue;
      }
      outcome.failed += 1;
      if (options.abortOn?.(target)) {
        outcome.aborted = true;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return outcome;
}
