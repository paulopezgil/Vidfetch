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
