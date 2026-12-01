/**
 * Chunked HTTP transfer for signed media URLs.
 *
 * The API streams a finished file from an HMAC-signed URL. Saving it to a phone
 * used to be one opaque `fetch()`, which left the UI with nothing to show while
 * a large video crossed a slow link. Here the file is requested as contiguous
 * `Range` slices so every byte can be reported as it arrives.
 *
 * The server is trusted only as far as it proves itself: a slice must answer
 * `206` with the exact `Content-Range` we asked for. When the token has no
 * size, or the server ignores `Range`, the transfer degrades to one plain
 * request (still reporting progress when `Content-Length` is readable).
 */
import { translate } from "../i18n";

/** Default slice size (4 MiB): large enough to stay efficient, small enough
 * to keep the progress bar moving on a mobile connection. */
export const DEFAULT_CHUNK_SIZE = 4 * 1024 * 1024;

/** Attempts per slice, including the first try. */
export const MAX_CHUNK_ATTEMPTS = 3;

/** Short, abortable backoff between slice attempts. */
const RETRY_DELAYS_MS = [300, 900];

/** Shown when the transfer cannot continue for a network/HTTP reason. */
export function transferFailedMessage(): string {
  return translate("transfers.failedSend");
}

/** Shown when the assembled blob does not match the advertised size. */
export function transferIncompleteMessage(): string {
  return translate("transfers.incomplete");
}

/** Shown when no signed URL could be used at all. */
export function transferPrepareFailedMessage(): string {
  return translate("transfers.prepareFailed");
}

/** Shown when the server answered with an empty body. */
export function transferEmptyMessage(): string {
  return translate("transfers.empty");
}

/** Report emitted while bytes are arriving. */
export interface TransferProgress {
  /** Bytes assembled so far. */
  received: number;
  /** Expected total in bytes, or `0` while unknown. */
  total: number;
  /** Rolling average throughput, in bytes per second. */
  speedBytesPerSecond: number;
}

export interface ChunkedFetchOptions {
  /** Signed media URL. */
  url: string;
  /** Size advertised by the media token; `null`/absent forces a plain fetch. */
  totalBytes?: number | null;
  /** Slice size; defaults to {@link DEFAULT_CHUNK_SIZE}. */
  chunkSize?: number;
  /** Abort handle; rejects with an `AbortError` when fired. */
  signal?: AbortSignal;
  /** Called with every batch of received bytes. */
  onProgress?: (progress: TransferProgress) => void;
}

/** Transfer failure carrying a message that is safe to show in the UI. */
export class MediaTransferError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MediaTransferError";
  }
}

interface ParsedContentRange {
  start: number;
  end: number;
  /** Full resource size, or `null` for `*`. */
  total: number | null;
}

function normalizeTotal(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return Math.floor(value);
}

function abortError(): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException(translate("transfers.aborted"), "AbortError");
  }
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/** Abortable `setTimeout`, so cancellation never waits out a backoff. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Parse `bytes 0-4194303/12345678`; `*` totals are accepted. */
function parseContentRange(value: string | null): ParsedContentRange | null {
  if (!value) return null;
  const match = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(value.trim());
  if (!match) return null;

  const start = Number(match[1]);
  const end = Number(match[2]);
  const total = match[3] === "*" ? null : Number(match[3]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return null;
  if (end < start) return null;
  if (total !== null && (!Number.isSafeInteger(total) || total <= 0)) {
    return null;
  }
  return { start, end, total };
}

/**
 * Read a response body into one byte array, reporting size as it grows.
 *
 * Streaming keeps the progress bar smooth inside a slice; browsers without a
 * readable body fall back to a single `arrayBuffer()` read.
 */
async function readBody(
  response: Response,
  onBytes: (count: number) => void,
): Promise<Uint8Array> {
  const body = response.body;
  if (!body || typeof body.getReader !== "function") {
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.byteLength > 0) onBytes(bytes.byteLength);
    return bytes;
  }

  const reader = body.getReader();
  const parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      parts.push(value);
      length += value.byteLength;
      onBytes(value.byteLength);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes;
}

/**
 * One ranged request with a bounded retry loop.
 *
 * A `200` is returned to the caller, which treats it as "Range ignored" and
 * falls back to the whole-file path. Client errors (other than 429) fail fast.
 */
async function requestRange(
  url: string,
  start: number,
  end: number,
  signal?: AbortSignal,
): Promise<Response> {
  for (let attempt = 0; attempt < MAX_CHUNK_ATTEMPTS; attempt += 1) {
    if (attempt > 0) {
      const delay =
        RETRY_DELAYS_MS[Math.min(attempt - 1, RETRY_DELAYS_MS.length - 1)];
      await sleep(delay, signal);
    }
    assertNotAborted(signal);

    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Range: `bytes=${start}-${end}` },
        credentials: "omit",
        cache: "no-store",
        signal,
      });
    } catch (error) {
      if (isAbortError(error) || signal?.aborted) throw abortError();
      continue;
    }

    if (response.status === 206 || response.status === 200) return response;

    // 5xx and throttling are worth another try; anything else is final.
    if (response.status >= 500 || response.status === 429) continue;
    throw new MediaTransferError(transferFailedMessage());
  }

  throw new MediaTransferError(transferFailedMessage());
}

/** Plain, non-ranged request used when the server cannot serve slices. */
async function requestWhole(
  url: string,
  signal?: AbortSignal,
): Promise<Response> {
  assertNotAborted(signal);
  try {
    return await fetch(url, {
      credentials: "omit",
      cache: "no-store",
      signal,
    });
  } catch (error) {
    if (isAbortError(error) || signal?.aborted) throw abortError();
    throw new MediaTransferError(transferFailedMessage());
  }
}

/**
 * Transfer a signed media URL and return the assembled file.
 *
 * Slices are requested in order at {@link DEFAULT_CHUNK_SIZE} (or the caller's
 * size), validated against their `Content-Range`, and concatenated into one
 * `Blob`. Progress is reported throughout; failures surface as
 * {@link MediaTransferError} with localized copy, never a raw network error.
 */
export async function fetchMediaInChunks(
  options: ChunkedFetchOptions,
): Promise<Blob> {
  const {
    url,
    totalBytes,
    chunkSize = DEFAULT_CHUNK_SIZE,
    signal,
    onProgress,
  } = options;

  if (!url) throw new MediaTransferError(transferPrepareFailedMessage());

  const expected = normalizeTotal(totalBytes);
  const startedAt = Date.now();
  let received = 0;
  let total = expected ?? 0;

  const publish = (): void => {
    if (!onProgress) return;
    const seconds = (Date.now() - startedAt) / 1000;
    const speed =
      seconds >= 0.15 && received > 0
        ? Math.round(received / seconds)
        : 0;
    onProgress({ received, total, speedBytesPerSecond: speed });
  };

  const finish = (blob: Blob): Blob => {
    if (blob.size === 0) throw new MediaTransferError(transferEmptyMessage());
    if (expected !== null && blob.size !== expected) {
      throw new MediaTransferError(transferIncompleteMessage());
    }
    received = blob.size;
    total = expected ?? blob.size;
    publish();
    return blob;
  };

  /** Consume a full-body response as the whole file (fallback path). */
  const consumeWhole = async (
    response: Response,
    fallbackTotal: number | null,
  ): Promise<Blob> => {
    if (!response.ok) throw new MediaTransferError(transferFailedMessage());

    const headerLength = Number(response.headers.get("content-length") ?? "");
    const declared =
      Number.isFinite(headerLength) && headerLength > 0
        ? Math.floor(headerLength)
        : (fallbackTotal ?? 0);
    total = declared > 0 ? declared : 0;
    received = 0;

    const contentType = response.headers.get("content-type");
    const bytes = await readBody(response, (count) => {
      received += count;
      publish();
    });
    const blob = new Blob(
      [bytes as BlobPart],
      contentType ? { type: contentType } : undefined,
    );
    return finish(blob);
  };

  assertNotAborted(signal);

  // Without a size there is no reliable slice map: one plain request, with
  // progress still driven by `Content-Length` when the server sends it.
  if (expected === null) {
    return consumeWhole(await requestWhole(url, signal), null);
  }

  const size = Math.max(1, Math.floor(chunkSize));
  const parts: Uint8Array[] = [];
  let mime = "";
  let offset = 0;

  while (offset < expected) {
    assertNotAborted(signal);
    const end = Math.min(offset + size, expected) - 1;

    const response = await requestRange(url, offset, end, signal);
    if (response.status === 200) {
      // The server ignored `Range`: this response already holds the file.
      return consumeWhole(response, expected);
    }

    const range = parseContentRange(response.headers.get("content-range"));
    const matches =
      range !== null &&
      range.start === offset &&
      range.end === end &&
      (range.total === null || range.total === expected);
    if (!matches) throw new MediaTransferError(transferIncompleteMessage());

    if (!mime) mime = response.headers.get("content-type") || "";

    const expectedLength = end - offset + 1;
    const before = received;
    const bytes = await readBody(response, (count) => {
      received += count;
      publish();
    });
    if (bytes.byteLength !== expectedLength) {
      // Leave the running total honest if a short slice is rejected.
      received = before;
      publish();
      throw new MediaTransferError(transferIncompleteMessage());
    }

    parts.push(bytes);
    offset = end + 1;
  }

  // `Uint8Array` buffers are accepted at runtime; the DOM lib narrows
  // `BlobPart` to `ArrayBuffer`-backed views only.
  const blob = new Blob(parts as unknown as BlobPart[], mime ? { type: mime } : undefined);
  return finish(blob);
}
