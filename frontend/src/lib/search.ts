/**
 * Pure logic for the Home search (#46, issue #54).
 *
 * Everything that decides what the screen shows lives here, free of React and
 * of the network, so the state machine, the quiet-retry policy and the
 * "already downloading" matching can be tested on their own.
 */
import type { DownloadJob, SearchResult } from "../types/v2";

/** Pause before a keystroke-triggered search is sent. */
export const SEARCH_DEBOUNCE_MS = 500;
/** Shorter than this is not a search yet. */
export const MIN_QUERY_CHARS = 2;
/**
 * Quiet retries: five attempts in total, with these pauses between them
 * (~29 s of waiting plus request time). Only after the last failure does the
 * single calm message appear.
 */
export const SEARCH_RETRY_DELAYS_MS = [2000, 4000, 8000, 15000] as const;
export const MAX_SEARCH_ATTEMPTS = SEARCH_RETRY_DELAYS_MS.length + 1;

export type SearchInputKind = "empty" | "link" | "search";

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** What the one smart field should do with its current text. */
export function searchInputKind(value: string): SearchInputKind {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  return isHttpUrl(trimmed) ? "link" : "search";
}

export function normalizeSearchQuery(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** True when the field's text should trigger a search. */
export function isSearchableQuery(value: string): boolean {
  return (
    searchInputKind(value) === "search" &&
    normalizeSearchQuery(value).length >= MIN_QUERY_CHARS
  );
}

// ---------------------------------------------------------------------------
// State machine
// ---------------------------------------------------------------------------

export type SearchStatus = "idle" | "loading" | "results" | "empty" | "gaveUp";

export interface SearchState {
  status: SearchStatus;
  /** The query the current run belongs to. */
  query: string;
  /** Previous results stay visible while a new query loads. */
  items: SearchResult[];
  /** Attempts spent on the current query (1-based while running). */
  attempt: number;
}

export const initialSearchState: SearchState = {
  status: "idle",
  query: "",
  items: [],
  attempt: 0,
};

export type SearchAction =
  | { type: "started"; query: string }
  | { type: "attempt"; query: string }
  | { type: "succeeded"; query: string; items: SearchResult[] }
  | { type: "failed"; query: string }
  | { type: "reset" };

/**
 * Transitions of the search box.
 *
 * Every action but `started`/`reset` carries the query it belongs to; an action
 * for an older query is ignored, which is what stops a slow answer from
 * overwriting a newer search.
 */
export function searchReducer(
  state: SearchState,
  action: SearchAction,
): SearchState {
  switch (action.type) {
    case "started":
      return {
        status: "loading",
        query: action.query,
        items: state.items,
        attempt: 1,
      };
    case "reset":
      return initialSearchState;
    default:
      if (action.query !== state.query) return state;
  }

  switch (action.type) {
    case "attempt":
      return { ...state, status: "loading", attempt: state.attempt + 1 };
    case "succeeded":
      return {
        status: action.items.length > 0 ? "results" : "empty",
        query: action.query,
        items: action.items,
        attempt: 0,
      };
    case "failed":
      return state.attempt >= MAX_SEARCH_ATTEMPTS
        ? { ...state, status: "gaveUp" }
        : state;
    default:
      return state;
  }
}

// ---------------------------------------------------------------------------
// Quiet retry runner
// ---------------------------------------------------------------------------

export interface SearchRunCallbacks {
  onAttempt: (attempt: number) => void;
  onSuccess: (items: SearchResult[]) => void;
  onGiveUp: () => void;
  /** True when the run is stale (newer input, unmount) and must stop. */
  shouldStop: () => boolean;
  sleep: (ms: number) => Promise<void>;
}

/**
 * Run one query with the quiet-retry policy.
 *
 * Failures are invisible until the attempts are spent: no error is raised and
 * no message is produced here, only `onGiveUp` after the last one. A stale run
 * stops at the next checkpoint and never reports anything.
 */
export async function runSearchWithRetries(
  query: string,
  searchFn: (query: string) => Promise<SearchResult[]>,
  callbacks: SearchRunCallbacks,
): Promise<void> {
  for (let attempt = 1; attempt <= MAX_SEARCH_ATTEMPTS; attempt += 1) {
    if (callbacks.shouldStop()) return;
    callbacks.onAttempt(attempt);
    try {
      const items = await searchFn(query);
      if (callbacks.shouldStop()) return;
      callbacks.onSuccess(items);
      return;
    } catch {
      if (callbacks.shouldStop()) return;
      if (attempt >= MAX_SEARCH_ATTEMPTS) {
        callbacks.onGiveUp();
        return;
      }
      await callbacks.sleep(SEARCH_RETRY_DELAYS_MS[attempt - 1]);
    }
  }
}

// ---------------------------------------------------------------------------
// "Already downloading" matching
// ---------------------------------------------------------------------------

/** Hosts whose URLs can carry a YouTube video id. */
function isYouTubeHost(host: string): boolean {
  return (
    host === "youtu.be" ||
    host.endsWith(".youtu.be") ||
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtube-nocookie.com" ||
    host.endsWith(".youtube-nocookie.com")
  );
}

/** The YouTube video id inside a watch/share/shorts/embed URL, when present. */
export function videoIdFromUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!isYouTubeHost(host)) return null;
  if (host === "youtu.be" || host.endsWith(".youtu.be")) {
    return url.pathname.split("/").filter(Boolean)[0] ?? null;
  }
  const fromQuery = url.searchParams.get("v");
  if (fromQuery) return fromQuery;
  const match = url.pathname.match(/^\/(shorts|embed|live)\/([A-Za-z0-9_-]{6,})/);
  return match ? match[2] : null;
}

/**
 * The active job that is already fetching this result, if any.
 *
 * Matched on the video id rather than the link text, because youtu.be and
 * youtube.com links are the same video and a user can paste either.
 */
export function matchingJobForResult(
  result: SearchResult,
  jobs: readonly DownloadJob[],
): DownloadJob | null {
  const videoId = result.video_id || videoIdFromUrl(result.webpage_url);
  if (!videoId) return null;
  return (
    jobs.find(
      (job) =>
        job.kind !== "playlist_item" && videoIdFromUrl(job.source_url) === videoId,
    ) ?? null
  );
}
