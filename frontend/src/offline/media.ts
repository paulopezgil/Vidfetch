import { useSyncExternalStore } from "react";
import {
  enqueueTransfer,
  getTransfer,
  registerTransferSink,
  getTransfersSnapshot,
  subscribeTransfers,
  TransferSinkError,
  type TransferItem,
  type TransferKind,
  type TransferSinkContext,
} from "../downloads/transfers";
import {
  listMediaEntries,
  putMediaEntry,
  readMediaEntry,
  type OfflineMediaEntry,
} from "./db";
import { cacheImageUrl } from "./images";
import { requestPersistentStorageOnce } from "./storage";
import { translate } from "../i18n";

/**
 * Local media cache.
 *
 * Completed audio transfers are copied into Cache Storage under a synthetic,
 * same-origin path so they never collide with real API routes. A matching
 * IndexedDB row keeps the size and MIME type for fast state checks and storage
 * usage accounting.
 *
 * Every helper fails closed: without Cache Storage or IndexedDB the app keeps
 * working online and playback simply falls back to the signed URL.
 */
export const MEDIA_CACHE_NAME = "vidfetch-media-v1";

/** Synthetic Cache Storage path, one entry per asset. */
export const MEDIA_KEY_PREFIX = "/__vidfetch_offline__/media/";

function storageUnavailableMessage(): string {
  return translate("offline.storageUnavailable");
}

function saveFailedMessage(): string {
  return translate("offline.saveFailed");
}

/**
 * Shown when the browser refuses a media copy for lack of space.
 *
 * The cloud copy stays untouched: only the local transfer is abandoned.
 */
export function quotaExceededMessage(): string {
  return translate("offline.quotaExceeded");
}

/** Normalize the different quota error shapes across browsers. */
function isQuotaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const name = "name" in error ? String(error.name) : "";
  const message = "message" in error ? String(error.message) : "";
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    /quota/i.test(message)
  );
}

const AUDIO_EXTENSIONS = new Set([
  "mp3",
  "m4a",
  "aac",
  "wav",
  "flac",
  "ogg",
  "opus",
]);

/** True when a stored selector or intent asks for a plain audio download. */
export function isAudioSelector(selector: string | null | undefined): boolean {
  const value = (selector ?? "").trim().toLowerCase();
  return (
    value.split("+")[0] === "audio" ||
    value.includes("mp3") ||
    value.includes("bestaudio")
  );
}

/** True when a track/asset is an audio song. */
export function isAudioAsset(input: {
  output_ext?: string | null;
  format_selector?: string | null;
}): boolean {
  const ext = (input.output_ext ?? "").replace(/^\./, "").toLowerCase();
  if (AUDIO_EXTENSIONS.has(ext)) return true;
  return isAudioSelector(input.format_selector);
}

export interface OfflineMediaStatus {
  /** True once the IndexedDB index has been read at least once. */
  loaded: boolean;
  /** Asset ids with a local copy. */
  saved: ReadonlySet<string>;
  /** Asset ids with a transfer queued or running. */
  saving: ReadonlySet<string>;
  /** Last failure per asset id, cleared on the next successful save. */
  errors: Readonly<Record<string, string>>;
  /** Number of saved media copies. */
  count: number;
  /** Total bytes held by the local media cache. */
  bytes: number;
}

const initialStatus: OfflineMediaStatus = {
  loaded: false,
  saved: new Set(),
  saving: new Set(),
  errors: {},
  count: 0,
  bytes: 0,
};

let status: OfflineMediaStatus = initialStatus;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

function update(patch: Partial<OfflineMediaStatus>): void {
  status = { ...status, ...patch };
  emit();
}

/**
 * Mirror the transfer queue into the legacy `saving` set.
 *
 * The offline control and the dashboard panel then agree on what is in flight
 * without either of them owning a second queue.
 */
function syncSaving(items: readonly TransferItem[]): void {
  const next = new Set<string>();
  for (const item of items) {
    if (
      item.destination === "offline" &&
      (item.status === "queued" || item.status === "downloading")
    ) {
      next.add(item.assetId);
    }
  }
  if (
    next.size === status.saving.size &&
    [...next].every((assetId) => status.saving.has(assetId))
  ) {
    return;
  }
  update({ saving: next });
}

// The engine notifies without arguments; read the settled snapshot instead.
subscribeTransfers(() => syncSaving(getTransfersSnapshot().items));

function recordError(assetId: string, message: string): void {
  update({ errors: { ...status.errors, [assetId]: message } });
}

function clearError(assetId: string): void {
  if (!(assetId in status.errors)) return;
  const next = { ...status.errors };
  delete next[assetId];
  update({ errors: next });
}

function adoptEntry(entry: OfflineMediaEntry): void {
  if (status.saved.has(entry.assetId)) return;
  const saved = new Set(status.saved);
  saved.add(entry.assetId);
  update({
    saved,
    count: saved.size,
    bytes: status.bytes + Math.max(0, entry.size || 0),
  });
}

/** Current snapshot, stable between updates. */
export function getOfflineMediaStatus(): OfflineMediaStatus {
  return status;
}

/** Subscribe to media-cache changes (`useSyncExternalStore` compatible). */
export function subscribeOfflineMedia(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React binding for the media-cache status. */
export function useOfflineMedia(): OfflineMediaStatus {
  return useSyncExternalStore(
    subscribeOfflineMedia,
    getOfflineMediaStatus,
    getOfflineMediaStatus,
  );
}

/** True when the browser exposes both stores the cache depends on. */
function storageAvailable(): boolean {
  return (
    typeof caches !== "undefined" &&
    typeof indexedDB !== "undefined" &&
    typeof Response !== "undefined"
  );
}

/** Stable Cache Storage key for one asset. */
export function offlineMediaKey(assetId: string): string {
  return `${MEDIA_KEY_PREFIX}${encodeURIComponent(assetId)}`;
}

let loadPromise: Promise<OfflineMediaStatus> | null = null;

/**
 * Read the IndexedDB media index into the status store.
 *
 * Called once when the app shell mounts; a second call reuses the in-flight or
 * settled promise unless `force` is set.
 */
export function loadOfflineIndex(force = false): Promise<OfflineMediaStatus> {
  if (loadPromise && !force) return loadPromise;

  loadPromise = listMediaEntries().then((entries) => {
    const saved = new Set(entries.map((entry) => entry.assetId));
    const bytes = entries.reduce(
      (total, entry) => total + Math.max(0, entry.size || 0),
      0,
    );
    update({
      loaded: true,
      saved,
      count: saved.size,
      bytes,
    });
    return status;
  });

  return loadPromise;
}

/**
 * Recompute saved media from IndexedDB.
 *
 * Returns the number of copies and their total size; the status store is
 * refreshed as a side effect.
 */
export async function estimateOfflineUsage(): Promise<{
  count: number;
  bytes: number;
}> {
  const entries = await listMediaEntries();
  const saved = new Set(entries.map((entry) => entry.assetId));
  const bytes = entries.reduce(
    (total, entry) => total + Math.max(0, entry.size || 0),
    0,
  );
  update({ loaded: true, saved, count: saved.size, bytes });
  return { count: saved.size, bytes };
}

/** Whether an asset already has a local copy (fast, from the status store). */
export function hasOfflineMedia(assetId: string): boolean {
  return status.saved.has(assetId);
}

/** Last error recorded for an asset, if any. */
export function offlineMediaError(assetId: string): string | null {
  return status.errors[assetId] ?? null;
}

/** Read the locally cached blob for an asset, or `null` when missing. */
export async function getOfflineMediaBlob(
  assetId: string,
): Promise<Blob | null> {
  if (!assetId || typeof caches === "undefined") return null;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const response = await cache.match(offlineMediaKey(assetId));
    if (!response) return null;
    return await response.blob();
  } catch {
    return null;
  }
}

/**
 * Delete a Cache Storage entry that was written only partially.
 *
 * Internal rollback only: there is no user-facing path that removes a saved
 * song. The IndexedDB metadata row is written only after a complete cache
 * write, so it is left untouched; this keeps a copy saved by another tab safe.
 */
async function rollbackMediaCopy(assetId: string): Promise<void> {
  // A complete copy may have been indexed by another tab in the meantime;
  // never discard a saved song just because this transfer failed.
  const saved = await readMediaEntry(assetId);
  if (saved) {
    adoptEntry(saved);
    return;
  }

  try {
    if (typeof caches !== "undefined") {
      const cache = await caches.open(MEDIA_CACHE_NAME);
      await cache.delete(offlineMediaKey(assetId));
    }
  } catch {
    // The entry may never have been written; nothing else to clean up.
  }
}

/**
 * Store an assembled blob in Cache Storage and index it.
 *
 * This is the offline destination of the transfer queue: the network and the
 * progress UI live in `downloads/transfers`, while the durable copy, quota
 * mapping, rollback and persistence request stay here.
 */
async function storeOfflineCopy(
  blob: Blob,
  context: TransferSinkContext,
): Promise<void> {
  const { assetId, token } = context;
  let cacheAttempted = false;

  // Warm the artwork cache alongside the media transfer, so a saved song still
  // shows its cover offline. A thumbnail failure never aborts the copy.
  if (token.thumbnail_url) {
    void cacheImageUrl(token.thumbnail_url);
  }

  try {
    const mime = context.mime || blob.type || "audio/mpeg";
    const cache = await caches.open(MEDIA_CACHE_NAME);
    cacheAttempted = true;
    await cache.put(
      offlineMediaKey(assetId),
      new Response(blob, {
        headers: {
          "Content-Type": mime,
          "Content-Length": String(blob.size),
        },
      }),
    );

    const entry: OfflineMediaEntry = {
      assetId,
      size: blob.size,
      savedAt: Date.now(),
      mime,
    };
    const stored = await putMediaEntry(entry);
    if (!stored) {
      // Keep the two stores consistent: no metadata means no copy.
      throw new TransferSinkError(storageUnavailableMessage());
    }

    adoptEntry(entry);
    clearError(assetId);
    // First successful copy: ask the browser to keep it across eviction.
    void requestPersistentStorageOnce();
  } catch (error) {
    const quota = isQuotaError(error);
    if (cacheAttempted || quota) {
      // A quota failure can leave a partial Cache Storage entry behind.
      await rollbackMediaCopy(assetId);
    }
    const message =
      quota
        ? quotaExceededMessage()
        : error instanceof TransferSinkError
          ? error.message
          : saveFailedMessage();
    recordError(assetId, message);
    throw new TransferSinkError(message);
  }
}

registerTransferSink("offline", storeOfflineCopy);

/** In-flight saves per asset, so repeated taps share one promise. */
const inFlight = new Map<string, Promise<boolean>>();

/** Optional display metadata for a queued offline copy. */
export interface OfflineSaveMeta {
  title?: string;
  kind?: TransferKind;
  extension?: string | null;
}

/**
 * Copy an asset into the local media cache.
 *
 * Resolves `true` when a copy exists at the end (including one that was
 * already saved), `false` when the transfer failed. The network side is the
 * shared chunked transfer queue, so the dashboard shows real progress; at most
 * two transfers run at once and repeated calls for one asset share a promise.
 */
export function saveOfflineMedia(
  assetId: string,
  meta: OfflineSaveMeta = {},
): Promise<boolean> {
  if (!assetId) return Promise.resolve(false);

  const running = inFlight.get(assetId);
  if (running) return running;
  if (status.saved.has(assetId)) return Promise.resolve(true);

  const promise = (async (): Promise<boolean> => {
    if (!storageAvailable()) {
      recordError(assetId, storageUnavailableMessage());
      return false;
    }
    // index may still be loading; never download a copy we already hold.
    const existing = await readMediaEntry(assetId);
    if (existing) {
      adoptEntry(existing);
      return true;
    }

    const handle = enqueueTransfer({
      assetId,
      title: meta.title ?? translate("transfers.defaultTitle"),
      destination: "offline",
      kind: meta.kind ?? "audio",
      extension: meta.extension ?? null,
    });
    const result = await handle.promise;
    if (result.ok) return true;
    if (!result.cancelled) {
      const transferError = getTransfer(assetId, "offline")?.error;
      recordError(assetId, transferError ?? saveFailedMessage());
    }
    return false;
  })();

  inFlight.set(assetId, promise);
  void promise.then(
    () => inFlight.delete(assetId),
    () => inFlight.delete(assetId),
  );
  return promise;
}
