import { useCallback, useEffect, useReducer, useRef } from "react";
import { searchVideos } from "./api";
import {
  SEARCH_DEBOUNCE_MS,
  initialSearchState,
  isSearchableQuery,
  normalizeSearchQuery,
  runSearchWithRetries,
  searchReducer,
  type SearchState,
} from "./search";

interface UseYouTubeSearchOptions {
  /** Called once per query when its run starts, e.g. to mirror it into `?q=`. */
  onQueryChange?: (query: string) => void;
  /** Injectable for tests; defaults to the real API call. */
  searchFn?: (query: string) => Promise<import("../types/v2").SearchResult[]>;
}

export interface YouTubeSearch {
  state: SearchState;
  /** Run the current query again right away (the gave-up retry button). */
  retry: () => void;
  /** Run the field's current text now, without waiting for the debounce. */
  submit: () => void;
}

/**
 * Debounced YouTube search driven by the smart field's text.
 *
 * The field's text is the only input: links and short text reset the search,
 * anything else starts a debounced run with the quiet-retry policy. A run that
 * becomes stale (the user kept typing, or the component unmounted) stops at
 * its next checkpoint and never touches the state, so a slow answer cannot
 * overwrite a newer search.
 */
export function useYouTubeSearch(
  input: string,
  options: UseYouTubeSearchOptions = {},
): YouTubeSearch {
  const [state, dispatch] = useReducer(searchReducer, initialSearchState);
  const searchFn = options.searchFn ?? defaultSearchFn;
  const onQueryChange = options.onQueryChange;

  // Refs keep the async run loop away from the effect's dependency list: the
  // loop must see the latest callbacks without restarting on every render.
  const runIdRef = useRef(0);
  const stateRef = useRef(state);
  stateRef.current = state;
  const inputRef = useRef(input);
  inputRef.current = input;
  const searchFnRef = useRef(searchFn);
  searchFnRef.current = searchFn;
  const onQueryChangeRef = useRef(onQueryChange);
  onQueryChangeRef.current = onQueryChange;
  /** The query of the run already started for the current text, if any. */
  const lastRunRef = useRef<string | null>(null);
  /** The last query mirrored to the caller, so repeats do not navigate. */
  const mirroredRef = useRef<string | null>(null);

  const mirror = useCallback((query: string) => {
    if (mirroredRef.current === query) return;
    mirroredRef.current = query;
    onQueryChangeRef.current?.(query);
  }, []);

  const run = useCallback((query: string) => {
    const runId = ++runIdRef.current;
    lastRunRef.current = query;
    const shouldStop = () => runIdRef.current !== runId;
    mirror(query);
    dispatch({ type: "started", query });
    void runSearchWithRetries(
      query,
      (q) => searchFnRef.current(q),
      {
        onAttempt: (attempt) => {
          if (shouldStop()) return;
          if (attempt > 1) dispatch({ type: "attempt", query });
        },
        onSuccess: (items) => {
          if (shouldStop()) return;
          dispatch({ type: "succeeded", query, items });
        },
        onGiveUp: () => {
          if (shouldStop()) return;
          // The reducer has counted every attempt; the last failure flips it.
          dispatch({ type: "failed", query });
        },
        shouldStop,
        sleep: (ms) =>
          new Promise<void>((resolve) => {
            setTimeout(resolve, ms);
          }),
      },
    );
  }, [mirror]);

  useEffect(() => {
    // Any change of the field invalidates a run still in flight, so a slow
    // answer can never land on text the user has already moved past. The
    // previous run's marker is cleared too: the change already killed that
    // run, so the debounced timer must be free to start a fresh one even when
    // the edited text normalizes to the same query (e.g. a trailing space).
    runIdRef.current += 1;
    lastRunRef.current = null;
    if (!isSearchableQuery(input)) {
      // A link, an empty field or a one-character query: no search.
      mirror("");
      dispatch({ type: "reset" });
      return;
    }
    const query = normalizeSearchQuery(input);
    const timer = setTimeout(() => {
      // An explicit submit may already have started this exact query.
      if (lastRunRef.current !== query) run(query);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input, run]);

  useEffect(
    () => () => {
      // Unmount: invalidate any run still sleeping between attempts.
      runIdRef.current += 1;
    },
    [],
  );

  const retry = useCallback(() => {
    const query = stateRef.current.query;
    if (query) run(query);
  }, [run]);

  const submit = useCallback(() => {
    const value = inputRef.current;
    if (isSearchableQuery(value)) run(normalizeSearchQuery(value));
  }, [run]);

  return { state, retry, submit };
}

async function defaultSearchFn(query: string) {
  const page = await searchVideos(query);
  return page.items;
}
