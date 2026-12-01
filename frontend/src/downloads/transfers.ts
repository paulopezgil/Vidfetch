import { useSyncExternalStore } from "react";
import { getMediaToken, saveBlobToDevice } from "../lib/api";
import {
  MediaTransferError,
  fetchMediaInChunks,
  transferFailedMessage,
  transferPrepareFailedMessage,
} from "../lib/chunkedFetch";
import { translate } from "../i18n";
import type { MediaToken } from "../types/v2";

/**
 * In-app transfer queue.
 *
 * The server already holds every finished file; this store moves one of them
 * to the current device — either into the offline Cache Storage or into the
 * browser's download manager — in visible 4 MiB slices. State lives at module
 * scope so navigating between routes never interrupts a transfer, and the UI
 * subscribes through `useTransfers()` (`useSyncExternalStore`).
 *
 * At most two transfers run at once, mirroring the old offline save queue so a
 * slow link is not saturated by parallel requests.
 */

/** Destination semantics: local cache or an actual device file. */
export type TransferDestination = "offline" | "device";

/** Lifecycle of one transfer item. */
export type TransferStatus =
  | "queued"
  | "downloading"
  | "done"
  | "failed"
  | "cancelled";

/** Media family, used for icons and filename fallbacks. */
export type TransferKind = "audio" | "video" | "image";

/** One queued or finished file transfer. */
export interface TransferItem {
  /** `${destination}:${assetId}`. */
  id: string;
  assetId: string;
  title: string;
  /** Server-suggested name when available, otherwise a sanitized fallback. */
  filename: string;
  mime: string;
  kind: TransferKind;
  destination: TransferDestination;
  status: TransferStatus;
  /** Bytes assembled so far. */
  received: number;
  /** Expected bytes; `null` while the server has not advertised a size. */
  total: number | null;
  /** Bytes per second across the current transfer. */
  speed: number;
  /** Output extension (without the dot) for the filename fallback. */
  extension: string | null;
  /** User-facing failure message, or `null`. */
  error: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Aggregate counters the dashboard panel and inline rows display. */
export interface TransferSummary {
  /** Items that reached `done`. */
  completed: number;
  /** Items queued or downloading. */
  active: number;
  /** Every visible item, cancelled ones excluded. */
  total: number;
  receivedBytes: number;
  totalBytes: number;
  /** 0–100 across the queue; unknown-size items count once finished. */
  percent: number;
  speedBytesPerSecond: number;
}

/** What callers hand to {@link enqueueTransfer}. */
export interface TransferRequest {
  assetId: string;
  title: string;
  destination: TransferDestination;
  kind?: TransferKind;
  mime?: string | null;
  /** Output extension (without the dot) for the filename fallback. */
  extension?: string | null;
  /** Preferred name; the server's `filename` wins when it sends one. */
  filename?: string | null;
}

/** Result handed to callers that await a transfer. */
export interface TransferResult {
  ok: boolean;
  /** True when the user cancelled instead of the network failing. */
  cancelled?: boolean;
}

export interface TransferHandle {
  id: string;
  promise: Promise<TransferResult>;
}

/** Context a destination sink needs to store the assembled file. */
export interface TransferSinkContext {
  assetId: string;
  token: MediaToken;
  filename: string;
  mime: string;
}

type TransferSink = (blob: Blob, context: TransferSinkContext) => Promise<void>;

/** Failure raised by a destination sink; its message is safe for the UI. */
export class TransferSinkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransferSinkError";
  }
}

const MAX_CONCURRENT_TRANSFERS = 2;

/** How long a finished transfer stays visible on the dashboard. */
const DONE_TTL_MS = 60_000;
/** Failed/cancelled rows linger briefly so their retry action is reachable. */
const SETTLED_TTL_MS = 20_000;

const sinks = new Map<TransferDestination, TransferSink>();

/** Register how a destination stores an assembled blob. */
export function registerTransferSink(
  destination: TransferDestination,
  sink: TransferSink,
): void {
  sinks.set(destination, sink);
}

interface TransferEntry {
  item: TransferItem;
  controller: AbortController | null;
  /** Freshly minted token supplied by a caller, consumed by the next run. */
  seededToken: MediaToken | null;
  resolve: ((result: TransferResult) => void) | null;
  promise: Promise<TransferResult> | null;
  removalTimer: ReturnType<typeof setTimeout> | null;
}

const entries = new Map<string, TransferEntry>();
const order: string[] = [];
const queue: string[] = [];
let activeCount = 0;

const listeners = new Set<() => void>();

let snapshot: TransfersSnapshot = {
  items: [],
  summary: summarizeTransfers([]),
};

/** Immutable view of the queue consumed by `useTransfers()`. */
export interface TransfersSnapshot {
  items: TransferItem[];
  summary: TransferSummary;
}

/** Stable key for one asset/destination pair. */
export function transferId(
  destination: TransferDestination,
  assetId: string,
): string {
  return `${destination}:${assetId}`;
}

const MIME_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/flac": "flac",
  "audio/ogg": "ogg",
  "audio/opus": "opus",
  "audio/webm": "webm",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/x-matroska": "mkv",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

const KIND_EXTENSIONS: Record<TransferKind, string> = {
  audio: "mp3",
  video: "mp4",
  image: "jpg",
};

/** Make a name safe for a download across desktop and mobile browsers. */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120);
  return cleaned || translate("transfers.defaultTitle");
}

/**
 * Fallback name for a transfer when the token carries no `filename`.
 *
 * Uses the caller's extension, then the MIME type, then the media kind, and
 * always sanitizes the title so no browser rejects the download.
 */
export function fallbackFilename(
  title: string,
  extension: string | null | undefined,
  mime: string | null | undefined,
  kind: TransferKind,
): string {
  const ext =
    (extension ?? "").replace(/^\./, "").trim().toLowerCase() ||
    (mime ? MIME_EXTENSIONS[mime.split(";")[0].trim().toLowerCase()] : "") ||
    KIND_EXTENSIONS[kind];
  return `${sanitizeFilename(title)}.${ext}`;
}

/**
 * Aggregate progress across the visible queue.
 *
 * Cancelled items are ignored. An item without a known size contributes its
 * fraction only once it finishes, which keeps the aggregate honest while a
 * server that omits `size_bytes` is being read.
 */
export function summarizeTransfers(
  items: readonly TransferItem[],
): TransferSummary {
  let completed = 0;
  let active = 0;
  let total = 0;
  let receivedBytes = 0;
  let totalBytes = 0;
  let fractionSum = 0;
  let speed = 0;

  for (const item of items) {
    if (item.status === "cancelled") continue;
    total += 1;
    if (item.status === "done") completed += 1;
    else if (item.status === "queued" || item.status === "downloading") {
      active += 1;
    }

    const known =
      typeof item.total === "number" && item.total > 0 ? item.total : null;
    const received = Math.max(0, item.received);
    if (known) {
      receivedBytes += Math.min(received, known);
      totalBytes += known;
    } else if (item.status === "done") {
      receivedBytes += received;
      totalBytes += received;
    }

    if (item.status === "done") fractionSum += 1;
    else if (known) fractionSum += Math.min(received / known, 1);

    if (item.status === "downloading") speed += item.speed;
  }

  const percent = total > 0 ? Math.round((fractionSum / total) * 100) : 0;
  return {
    completed,
    active,
    total,
    receivedBytes,
    totalBytes,
    percent: Math.min(100, Math.max(0, percent)),
    speedBytesPerSecond: speed,
  };
}

/**
 * Public copies of the queue items.
 *
 * An item copy is reused until its `updatedAt` changes, so a component that
 * watches one asset (an offline button, an inline row bar) only re-renders
 * when that item actually moved, not on every unrelated progress tick.
 */
const publicItems = new Map<string, TransferItem>();

function buildSnapshot(): TransfersSnapshot {
  const items: TransferItem[] = [];

  for (const id of order) {
    const entry = entries.get(id);
    if (!entry) continue;
    const previous = publicItems.get(id);
    if (!previous || previous.updatedAt !== entry.item.updatedAt) {
      const next = { ...entry.item };
      publicItems.set(id, next);
      items.push(next);
    } else {
      items.push(previous);
    }
  }

  for (const id of [...publicItems.keys()]) {
    if (!entries.has(id)) publicItems.delete(id);
  }

  return { items, summary: summarizeTransfers(items) };
}

function emit(): void {
  snapshot = buildSnapshot();
  listeners.forEach((listener) => listener());
}

/** Current snapshot, stable between updates. */
export function getTransfersSnapshot(): TransfersSnapshot {
  return snapshot;
}

/** Subscribe to queue changes (`useSyncExternalStore` compatible). */
export function subscribeTransfers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React binding for the transfer queue. */
export function useTransfers(): TransfersSnapshot {
  return useSyncExternalStore(
    subscribeTransfers,
    getTransfersSnapshot,
    getTransfersSnapshot,
  );
}

/** One item by asset/destination, or `null`. Treat it as read-only. */
export function getTransfer(
  assetId: string,
  destination: TransferDestination,
): TransferItem | null {
  return publicItems.get(transferId(destination, assetId)) ?? null;
}

function getTransferSnapshot(
  assetId: string,
  destination: TransferDestination,
): TransferItem | null {
  return publicItems.get(transferId(destination, assetId)) ?? null;
}

/**
 * Subscribe to one asset/destination.
 *
 * Returns a stable reference while that item is unchanged, which keeps the
 * per-row progress indicators cheap on long library pages.
 */
export function useTransfer(
  assetId: string | null | undefined,
  destination: TransferDestination,
): TransferItem | null {
  return useSyncExternalStore(
    subscribeTransfers,
    () => (assetId ? getTransferSnapshot(assetId, destination) : null),
    () => null,
  );
}

function messageOf(error: unknown): string {
  if (error instanceof MediaTransferError || error instanceof TransferSinkError) {
    return error.message;
  }
  return transferFailedMessage();
}

function clearRemoval(entry: TransferEntry): void {
  if (entry.removalTimer !== null) {
    clearTimeout(entry.removalTimer);
    entry.removalTimer = null;
  }
}

function scheduleRemoval(entry: TransferEntry, delay: number): void {
  clearRemoval(entry);
  entry.removalTimer = setTimeout(() => {
    entry.removalTimer = null;
    removeEntry(entry.item.id);
  }, delay);
}

function removeEntry(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  clearRemoval(entry);
  entries.delete(id);
  const index = order.indexOf(id);
  if (index >= 0) order.splice(index, 1);
  const queued = queue.indexOf(id);
  if (queued >= 0) queue.splice(queued, 1);
  emit();
}

function createItem(request: TransferRequest, existing?: TransferItem): TransferItem {
  const now = Date.now();
  return {
    id: transferId(request.destination, request.assetId),
    assetId: request.assetId,
    title: request.title.trim() || translate("transfers.defaultTitle"),
    filename: request.filename?.trim() || "",
    mime: request.mime?.trim() || "",
    kind: request.kind ?? "audio",
    extension: request.extension?.replace(/^\./, "").trim() || null,
    destination: request.destination,
    status: "queued",
    received: 0,
    total: null,
    speed: 0,
    error: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

function resetItem(item: TransferItem): void {
  item.status = "queued";
  item.received = 0;
  item.total = null;
  item.speed = 0;
  item.error = null;
  item.updatedAt = Date.now();
}

function finishEntry(entry: TransferEntry, result: TransferResult): void {
  const resolve = entry.resolve;
  entry.resolve = null;
  resolve?.(result);
}

function pump(): void {
  while (activeCount < MAX_CONCURRENT_TRANSFERS) {
    const id = queue.shift();
    if (!id) return;
    const entry = entries.get(id);
    if (!entry || entry.item.status !== "queued") continue;

    activeCount += 1;
    void run(entry).finally(() => {
      activeCount -= 1;
      pump();
    });
  }
}

async function run(entry: TransferEntry): Promise<void> {
  const item = entry.item;
  const controller = new AbortController();
  entry.controller = controller;

  item.status = "downloading";
  item.received = 0;
  item.speed = 0;
  item.error = null;
  item.updatedAt = Date.now();
  emit();

  try {
    const token = entry.seededToken ?? (await getMediaToken(item.assetId));
    entry.seededToken = null;
    if (!token?.url) throw new MediaTransferError(transferPrepareFailedMessage());

    if (!item.total && typeof token.size_bytes === "number" && token.size_bytes > 0) {
      item.total = token.size_bytes;
    }
    const serverFilename = token.filename?.trim();
    if (serverFilename) {
      item.filename = sanitizeFilename(serverFilename);
    } else if (!item.filename) {
      item.filename = fallbackFilename(
        item.title,
        item.extension,
        item.mime,
        item.kind,
      );
    }
    item.updatedAt = Date.now();
    emit();

    let lastEmit = 0;
    const blob = await fetchMediaInChunks({
      url: token.url,
      totalBytes: token.size_bytes ?? item.total,
      signal: controller.signal,
      onProgress: (progress) => {
        item.received = progress.received;
        if (progress.total > 0) item.total = progress.total;
        item.speed = progress.speedBytesPerSecond;
        const now = Date.now();
        if (now - lastEmit >= 100) {
          lastEmit = now;
          item.updatedAt = now;
          emit();
        }
      },
    });

    const sink = sinks.get(item.destination);
    if (!sink) throw new TransferSinkError(transferFailedMessage());

    const mime = blob.type || item.mime;
    await sink(blob, {
      assetId: item.assetId,
      token,
      filename: item.filename,
      mime,
    });

    item.mime = mime;
    item.status = "done";
    item.received = blob.size;
    item.total = blob.size;
    item.speed = 0;
    item.error = null;
    item.updatedAt = Date.now();
    emit();
    finishEntry(entry, { ok: true });
    scheduleRemoval(entry, DONE_TTL_MS);
  } catch (error) {
    item.speed = 0;
    if (controller.signal.aborted) {
      item.status = "cancelled";
      item.error = translate("transfers.cancelled");
      item.updatedAt = Date.now();
      emit();
      finishEntry(entry, { ok: false, cancelled: true });
      scheduleRemoval(entry, SETTLED_TTL_MS);
    } else {
      item.status = "failed";
      item.error = messageOf(error);
      item.updatedAt = Date.now();
      emit();
      finishEntry(entry, { ok: false });
    }
  } finally {
    entry.controller = null;
  }
}

/**
 * Queue a transfer.
 *
 * Re-enqueueing an asset that is already queued or downloading returns the
 * running promise, so a double tap never starts a second copy. A finished or
 * failed item is reset and started again.
 */
export function enqueueTransfer(
  request: TransferRequest,
  options: { token?: MediaToken } = {},
): TransferHandle {
  const id = transferId(request.destination, request.assetId);
  const existing = entries.get(id);

  if (
    existing &&
    existing.promise &&
    (existing.item.status === "queued" || existing.item.status === "downloading")
  ) {
    return { id, promise: existing.promise };
  }

  let entry: TransferEntry;
  if (existing) {
    clearRemoval(existing);
    existing.item = createItem(request, existing.item);
    entry = existing;
  } else {
    entry = {
      item: createItem(request),
      controller: null,
      seededToken: null,
      resolve: null,
      promise: null,
      removalTimer: null,
    };
    entries.set(id, entry);
    order.push(id);
  }

  entry.seededToken = options.token ?? null;

  const promise = new Promise<TransferResult>((resolve) => {
    entry.resolve = resolve;
  });
  entry.promise = promise;

  queue.push(id);
  emit();
  pump();

  return { id, promise };
}

/** Queue a device save (assembled blob handed to the download manager). */
export function startDeviceTransfer(
  input: Omit<TransferRequest, "destination">,
): TransferHandle {
  return enqueueTransfer({ ...input, destination: "device" });
}

/** Abort a queued or running transfer; other states are left alone. */
export function cancelTransfer(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  const { item } = entry;

  if (item.status === "queued") {
    const index = queue.indexOf(id);
    if (index >= 0) queue.splice(index, 1);
    item.status = "cancelled";
    item.speed = 0;
    item.error = translate("transfers.cancelled");
    item.updatedAt = Date.now();
    emit();
    finishEntry(entry, { ok: false, cancelled: true });
    scheduleRemoval(entry, SETTLED_TTL_MS);
    return;
  }

  if (item.status === "downloading") {
    item.error = translate("transfers.cancelled");
    item.speed = 0;
    entry.controller?.abort();
    emit();
  }
}

/** Restart a failed or cancelled transfer. */
export function retryTransfer(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  if (entry.item.status !== "failed" && entry.item.status !== "cancelled") return;

  clearRemoval(entry);
  resetItem(entry.item);
  entry.seededToken = null;
  entry.promise = new Promise<TransferResult>((resolve) => {
    entry.resolve = resolve;
  });
  queue.push(id);
  emit();
  pump();
}

/** Remove a settled item from the queue view. */
export function dismissTransfer(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  if (entry.item.status === "queued" || entry.item.status === "downloading") {
    cancelTransfer(id);
  }
  removeEntry(id);
}

// The device sink is pure UI: the prepared blob becomes a temporary object URL
// that the anchor click consumes, after which the URL is revoked.
registerTransferSink("device", async (blob, context) => {
  saveBlobToDevice(blob, context.filename);
});
