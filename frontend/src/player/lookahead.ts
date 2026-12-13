import type { MediaToken, Track } from "../types/v2";
import { resolveApiUrl } from "../lib/api";
import {
  EXPIRY_MARGIN_MS,
  sourceProblem,
  type PlayableElement,
} from "./mediaElement";

/** Everything the player needs to start a source without another request. */
export interface ResolvedSource {
  /** Blob URL for an offline copy, signed media URL otherwise. */
  url: string;
  /** Epoch milliseconds after which the source must be re-resolved. */
  expiresAt: number;
  /** Absolute artwork URL for the Media Session, when there is one. */
  artworkUrl: string | null;
  /** Whether `url` is a blob URL that the caller must revoke. */
  isBlob: boolean;
}

/** Injected lookups, so the resolver stays free of module-level imports. */
export interface LookaheadDeps {
  getOfflineMediaBlob: (assetId: string) => Promise<Blob | null>;
  getMediaToken: (assetId: string) => Promise<MediaToken>;
}

/**
 * Item that follows `currentIndex` in the play order, or `null` at the end.
 *
 * `order` holds queue positions, so a shuffled order is walked exactly like
 * `advance` walks it. A `currentIndex` that is absent from `order` (a stale
 * order the provider is about to rebuild) has no successor either.
 */
export function nextIndex(
  order: number[],
  currentIndex: number,
): number | null {
  const position = order.indexOf(currentIndex);
  if (position < 0) return null;
  return position + 1 < order.length ? order[position + 1] : null;
}

/** Token lifetime in epoch milliseconds, tolerant of a malformed payload. */
export function tokenExpiry(token: MediaToken): number {
  const parsed = Date.parse(token.expires_at);
  if (Number.isFinite(parsed)) return parsed;
  const seconds = Number(token.expires_in);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Date.now() + seconds * 1000;
  }
  return Date.now() + 60_000;
}

/** Refresh a source slightly before the server-side expiry. */
export function isExpired(
  expiresAt: number,
  now: number = Date.now(),
): boolean {
  return expiresAt === 0 || now >= expiresAt - EXPIRY_MARGIN_MS;
}

/**
 * Whether it is time to resolve the next source.
 *
 * Only a known remaining time can trigger it: an unknown duration (`NaN`,
 * `Infinity`) means the browser has not reported a length yet, and the caller
 * retries on `loadedmetadata` instead.
 */
export function shouldPrefetch(remainingSeconds: number): boolean {
  return Number.isFinite(remainingSeconds) && remainingSeconds <= 60;
}

/** Smallest shape of a prefetched source the swap decision needs. */
export interface PrefetchHandle {
  index: number;
  expiresAt: number;
  /**
   * The idle element already holding the source.
   *
   * Required on purpose: a caller that cannot say whether the element actually
   * loaded must not be allowed to claim a swap, or a prefetch that never
   * buffered is promoted at the track boundary and stays silent.
   */
  element: PlayableElement | null;
}

/**
 * Whether a prefetched source can be swapped in for `targetIndex` right now.
 *
 * The expiry is part of the decision, not a detail of the swap: a prefetched
 * signed URL that is already past its margin must never be assigned, or the
 * track would start and fail mid-play. The element's own readiness is part of
 * it for the same reason — the idle element's `error` and `pause` events are
 * filtered out as inactive, so a prefetch that never loaded looks healthy until
 * it is swapped in and stays silent.
 */
export function canSwap(
  prefetch: PrefetchHandle | null,
  targetIndex: number | null,
  now: number = Date.now(),
): boolean {
  if (!prefetch || targetIndex === null) return false;
  if (prefetch.index !== targetIndex) return false;
  if (isExpired(prefetch.expiresAt, now)) return false;
  if (!prefetch.element) return false;
  return (
    sourceProblem(prefetch.element, { expiresAt: prefetch.expiresAt, now }) ===
    "none"
  );
}

/**
 * Resolve a playable source for `track` before it is needed.
 *
 * Mirrors the source half of `loadSource`: the offline copy wins and needs no
 * network request at all, otherwise a short-lived signed token is minted. The
 * artwork goes through `resolveApiUrl` because a Media Session rejects a
 * relative `/api/...` path when the frontend is hosted apart from the API.
 */
export async function resolveSource(
  track: Track,
  deps: LookaheadDeps,
): Promise<ResolvedSource> {
  const local = await deps.getOfflineMediaBlob(track.asset_id);
  const trackArtwork = track.cover_url ?? track.thumbnail_url ?? null;

  if (local) {
    return {
      url: URL.createObjectURL(local),
      // A blob URL never expires, so playback never refreshes it mid-track.
      expiresAt: Number.MAX_SAFE_INTEGER,
      artworkUrl: trackArtwork ? resolveApiUrl(trackArtwork) : null,
      isBlob: true,
    };
  }

  const token = await deps.getMediaToken(track.asset_id);
  const artwork = trackArtwork ?? token.thumbnail_url ?? null;
  return {
    url: resolveApiUrl(token.url),
    expiresAt: tokenExpiry(token),
    artworkUrl: artwork ? resolveApiUrl(artwork) : null,
    isBlob: false,
  };
}
