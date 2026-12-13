import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Track } from "../types/v2";
import { getMediaToken } from "../lib/api";
import { mediaTypeFor } from "../lib/trackDisplay";
import { getOfflineMediaBlob } from "../offline/media";
import {
  canSwap,
  isExpired,
  nextIndex,
  resolveSource,
  shouldPrefetch,
  tokenExpiry,
  type ResolvedSource,
} from "./lookahead";
import { bindMediaSessionActions, syncMediaSession } from "./mediaSession";

/**
 * Next track resolved ahead of time, already assigned to an idle audio element.
 *
 * Swapping it in at the track boundary asks the browser for no request and no
 * `await`, which is the whole point: a locked phone may never run the page long
 * enough to mint a fresh signed URL.
 */
interface PrefetchedNext extends ResolvedSource {
  index: number;
  track: Track;
  element: HTMLAudioElement;
}

/** Media surface the current track needs: a detached audio or video element. */
export type MediaKind = "audio" | "video";

export interface PlayerContextValue {
  /** Track loaded in the bar, or `null` when the player is idle. */
  current: Track | null;
  /** Tracks the current item can advance through. */
  queue: Track[];
  /** Position of `current` inside `queue`. */
  index: number;
  /** Whether auto-advance walks a shuffled order of `queue`. */
  shuffle: boolean;
  /** Whether `next` has somewhere to go, following the active play order. */
  hasNext: boolean;
  isPlaying: boolean;
  position: number;
  duration: number;
  /** Signed thumbnail for the current track, when the API provides one. */
  artworkUrl: string | null;
  /** Playback volume between 0 and 1. */
  volume: number;
  /** Whether the current source is audio or video. */
  mediaKind: MediaKind | null;
  /**
   * Provider-owned video element. `VideoSurface` mounts it while the current
   * track is a video, so playback survives maximizing/minimizing the surface
   * and never creates a second competing element.
   */
  videoElement: HTMLVideoElement | null;
  /**
   * Load `track` and start playing. When `queue` is provided it becomes the
   * play order (the current item is located by id, or prepended if absent).
   */
  playTrack: (track: Track, queue?: Track[]) => void;
  togglePlay: () => void;
  next: () => void;
  previous: () => void;
  /**
   * Turn shuffle on or off. The queue keeps its items and the current track, so
   * toggling never interrupts playback; only the order `next`/`previous` follow
   * changes.
   */
  setShuffle: (shuffle: boolean) => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  /**
   * Replace a track's metadata in `current` and every matching queue entry.
   * Playback, position and the media source stay untouched: the edit only
   * changes what the surfaces display.
   */
  updateTrack: (track: Track) => void;
  /** Stop playback and return the bar to its idle state. */
  close: () => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

/** Audio playback uses the detached audio element; everything else is video. */
function mediaKindFor(track: Track): MediaKind {
  return mediaTypeFor(track) === "audio" ? "audio" : "video";
}

/**
 * `media.play()` rejects on autoplay policy or a replaced source.
 *
 * `onRejected` lets a caller that started playback optimistically (the prefetch
 * swap) fall back to the regular, asynchronous load path.
 */
function attemptPlay(media: HTMLMediaElement, onRejected?: () => void): void {
  const result = media.play();
  if (result && typeof result.catch === "function") {
    result.catch(() => {
      onRejected?.();
    });
  }
}

/** Stop one element and drop its source, leaving every other element alone. */
function detach(element: HTMLMediaElement): void {
  element.pause();
  element.removeAttribute("src");
  element.load();
}

/**
 * Persistent player shared by every route in the app shell.
 *
 * The provider owns an audio element and a video element, choosing the one that
 * matches the current track. Songs use the docked bar and its full-screen view;
 * videos are mounted by `VideoSurface`, which replaces the bar while a clip is
 * current.
 *
 * Playback state, the queue with auto-advance, and the short-lived signed URL
 * refresh all live here. Token or network failures never throw into the UI: the
 * active surface stays visible and paused.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [shuffle, setShuffleState] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(1);
  const [artworkUrl, setArtworkUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<MediaKind | null>(null);
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(
    null,
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  /**
   * Idle second audio element. It holds the lookahead source so the track
   * boundary becomes an element swap instead of a network round trip.
   */
  const spareAudioRef = useRef<HTMLAudioElement | null>(null);
  /** Element currently carrying the source; events from the other are ignored. */
  const mediaRef = useRef<HTMLMediaElement | null>(null);
  const currentRef = useRef<Track | null>(null);
  const playingRef = useRef(false);
  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(0);
  const shuffleRef = useRef(false);
  /**
   * Play order as indices into `queueRef`. Rebuilt when the queue itself
   * changes or shuffle is toggled, never on a plain advance: that is what keeps
   * a shuffled order stable while playback walks it.
   */
  const orderRef = useRef<number[]>([]);
  const volumeRef = useRef(1);
  const expiresAtRef = useRef(0);
  const loadIdRef = useRef(0);
  const retryRef = useRef(0);
  /** Lookahead source for the next track, or `null` when none is ready. */
  const prefetchRef = useRef<PrefetchedNext | null>(null);
  /** Generation counter for lookahead resolutions; stale ones are dropped. */
  const prefetchIdRef = useRef(0);
  /** Object URL of the current local copy, revoked on every source change. */
  const blobUrlRef = useRef<string | null>(null);

  const endedRef = useRef<() => void>(() => {});
  const errorRef = useRef<() => void>(() => {});
  const canPlayRef = useRef<() => void>(() => {});
  const prefetchNextRef = useRef<() => void>(() => {});

  const setPlaying = useCallback((value: boolean) => {
    playingRef.current = value;
    setIsPlaying(value);
  }, []);

  const getAudio = useCallback((): HTMLAudioElement => {
    if (audioRef.current) return audioRef.current;
    const audio = new Audio();
    audio.preload = "auto";
    audio.volume = volumeRef.current;
    audioRef.current = audio;
    return audio;
  }, []);

  const getVideo = useCallback((): HTMLVideoElement => {
    if (videoRef.current) return videoRef.current;
    const video = document.createElement("video");
    video.preload = "auto";
    video.playsInline = true;
    video.setAttribute("playsinline", "");
    video.volume = volumeRef.current;
    videoRef.current = video;
    return video;
  }, []);

  const getSpareAudio = useCallback((): HTMLAudioElement => {
    if (spareAudioRef.current) return spareAudioRef.current;
    const audio = new Audio();
    audio.preload = "auto";
    audio.volume = volumeRef.current;
    spareAudioRef.current = audio;
    return audio;
  }, []);

  /**
   * Drop the lookahead source: its element, its blob URL and its generation.
   *
   * Called on every change of the play order, because a prefetched track is only
   * valid for the item that follows at the moment it was resolved.
   */
  const clearPrefetch = useCallback(() => {
    prefetchIdRef.current += 1;
    const prefetch = prefetchRef.current;
    prefetchRef.current = null;
    if (!prefetch) return;
    if (prefetch.element !== mediaRef.current) detach(prefetch.element);
    if (prefetch.isBlob) URL.revokeObjectURL(prefetch.url);
  }, []);

  /** Take the lookahead source out of the ref without destroying it. */
  const takePrefetch = useCallback((): PrefetchedNext | null => {
    prefetchIdRef.current += 1;
    const prefetch = prefetchRef.current;
    prefetchRef.current = null;
    return prefetch;
  }, []);

  /**
   * Order to walk `queue` in. Shuffled orders keep the current track first so
   * turning shuffle on mid-track never jumps away from what is playing.
   */
  const buildOrder = useCallback(
    (length: number, startIndex: number, shuffleOn: boolean): number[] => {
      const indices = Array.from({ length }, (_, position) => position);
      if (!shuffleOn || length < 2) return indices;
      const rest = indices.filter((position) => position !== startIndex);
      for (let position = rest.length - 1; position > 0; position -= 1) {
        const swap = Math.floor(Math.random() * (position + 1));
        [rest[position], rest[swap]] = [rest[swap], rest[position]];
      }
      const valid = startIndex >= 0 && startIndex < length;
      return valid ? [startIndex, ...rest] : rest;
    },
    [],
  );

  const applyQueue = useCallback(
    (nextQueue: Track[], nextIndex: number) => {
      const keepsOrder =
        nextQueue === queueRef.current &&
        orderRef.current.length === nextQueue.length;
      queueRef.current = nextQueue;
      indexRef.current = nextIndex;
      if (!keepsOrder) {
        orderRef.current = buildOrder(
          nextQueue.length,
          nextIndex,
          shuffleRef.current,
        );
      }
      // A prefetch is only valid for the item that followed when it was
      // resolved, so any queue move drops it.
      clearPrefetch();
      setQueue(nextQueue);
      setIndex(nextIndex);
    },
    [buildOrder, clearPrefetch],
  );

  /**
   * Play order to walk, rebuilt first when a queue change skipped the rebuild.
   * The lookahead walks the same array, so it can never disagree with `advance`.
   */
  const ensureOrder = useCallback((): number[] => {
    if (orderRef.current.length !== queueRef.current.length) {
      orderRef.current = buildOrder(
        queueRef.current.length,
        indexRef.current,
        shuffleRef.current,
      );
    }
    return orderRef.current;
  }, [buildOrder]);

  /** Position of the current track inside the play order, or -1 when absent. */
  const orderPosition = useCallback((): number => {
    return ensureOrder().indexOf(indexRef.current);
  }, [ensureOrder]);

  /** Revoke the object URL of the previous local copy, if any. */
  const releaseBlobUrl = useCallback(() => {
    if (!blobUrlRef.current) return;
    URL.revokeObjectURL(blobUrlRef.current);
    blobUrlRef.current = null;
  }, []);

  /**
   * Drop the active source before loading a new one.
   *
   * Only the active element and the video element are reset: the idle second
   * audio element may hold the resolved lookahead, which must survive.
   */
  const resetMedia = useCallback(() => {
    const active = mediaRef.current;
    mediaRef.current = null;
    if (active) detach(active);
    const video = videoRef.current;
    if (video && video !== active) detach(video);
    releaseBlobUrl();
    expiresAtRef.current = 0;
  }, [releaseBlobUrl]);

  /** Load a signed source for `track`, optionally resuming mid-track. */
  const loadSource = useCallback(
    async (track: Track, autoplay: boolean, resumeAt = 0) => {
      const audio = getAudio();
      const video = getVideo();
      const kind = mediaKindFor(track);
      const media = kind === "video" ? video : audio;

      const loadId = ++loadIdRef.current;
      const startAt =
        Number.isFinite(resumeAt) && resumeAt > 0 ? resumeAt : 0;

      // Stop whatever was loaded before, so a failed token request can never
      // leave the previous track playing behind a paused bar.
      resetMedia();

      currentRef.current = track;
      setCurrent(track);
      // Show any artwork the track already carries while the source loads;
      // the signed token can add an asset thumbnail a moment later.
      setArtworkUrl(track.cover_url ?? track.thumbnail_url ?? null);
      setDuration(track.duration_seconds ?? 0);
      setPosition(startAt);
      setPlaying(false);
      setMediaKind(kind);

      const applyStartOffset = () => {
        if (startAt <= 0) return;
        const onMetadata = () => {
          media.removeEventListener("loadedmetadata", onMetadata);
          if (loadId !== loadIdRef.current) return;
          try {
            media.currentTime = startAt;
          } catch {
            // Seeking before the media is ready is not fatal.
          }
        };
        media.addEventListener("loadedmetadata", onMetadata);
      };

      try {
        // Prefer the local copy: it plays offline and needs no token. Songs and
        // videos both use the same cache; automatic transfers remain audio-only,
        // while a manually saved video is read here just like a song.
        const local = await getOfflineMediaBlob(track.asset_id);
        if (loadId !== loadIdRef.current) return;

        if (local) {
          const objectUrl = URL.createObjectURL(local);
          blobUrlRef.current = objectUrl;
          // A blob URL never expires, so do not refresh it on play.
          expiresAtRef.current = Number.MAX_SAFE_INTEGER;
          // Offline copies have no media token; use the track's own artwork.
          setArtworkUrl(track.cover_url ?? track.thumbnail_url ?? null);
          mediaRef.current = media;
          media.src = objectUrl;
          media.load();
          applyStartOffset();
          if (autoplay) attemptPlay(media);
          return;
        }

        const token = await getMediaToken(track.asset_id);
        if (loadId !== loadIdRef.current) return;

        expiresAtRef.current = tokenExpiry(token);
        // Prefer custom art, then the API's asset thumbnail from the track,
        // then the thumbnail carried by the signed token.
        const artwork =
          track.cover_url ??
          track.thumbnail_url ??
          token.thumbnail_url ??
          null;
        if (artwork) setArtworkUrl(artwork);
        mediaRef.current = media;
        media.src = token.url;
        media.load();
        applyStartOffset();

        if (autoplay) attemptPlay(media);
      } catch {
        if (loadId !== loadIdRef.current) return;
        // The signed URL could not be minted. Keep the track in the bar, but
        // paused and silent; nothing is surfaced to the user.
        mediaRef.current = null;
        media.removeAttribute("src");
        releaseBlobUrl();
        expiresAtRef.current = 0;
        setPlaying(false);
      }
    },
    [getAudio, getVideo, releaseBlobUrl, resetMedia, setPlaying],
  );

  /**
   * Resolve the next track while the current one is still playing.
   *
   * Only audio is prefetched into the idle element, and only while an audio
   * element is active: a second buffering video is not worth the memory. Every
   * early return keeps the regular `loadSource` path in charge. Idempotent per
   * index, so the `timeupdate` handler can call it freely.
   */
  const prefetchNext = useCallback(() => {
    const active = mediaRef.current;
    if (!active || active === videoRef.current) return;

    const targetIndex = nextIndex(ensureOrder(), indexRef.current);
    if (targetIndex === null) return;
    const track = queueRef.current[targetIndex];
    if (!track || mediaKindFor(track) !== "audio") return;

    const existing = prefetchRef.current;
    if (
      existing?.index === targetIndex &&
      !isExpired(existing.expiresAt)
    ) {
      return;
    }

    const element = getSpareAudio();
    // Dropping the previous lookahead also bumps the generation, so a slower
    // resolution started earlier can never overwrite this one.
    clearPrefetch();
    const generation = prefetchIdRef.current;

    void resolveSource(track, { getOfflineMediaBlob, getMediaToken })
      .then((source) => {
        if (generation !== prefetchIdRef.current) {
          // A later queue change or a newer lookahead superseded this one.
          if (source.isBlob) URL.revokeObjectURL(source.url);
          return;
        }
        element.src = source.url;
        element.load();
        prefetchRef.current = {
          ...source,
          index: targetIndex,
          track,
          element,
        };
      })
      .catch(() => {
        // A failed prefetch just means the slow path runs at the boundary.
      });
  }, [clearPrefetch, ensureOrder, getSpareAudio]);

  /**
   * Continue into `prefetch` synchronously: no request, no `await`.
   *
   * The prefetched element becomes the active one and the element that was
   * playing becomes the new spare. The caller has already moved the queue.
   */
  const swapTrack = useCallback(
    (prefetch: PrefetchedNext, track: Track) => {
      const incoming = prefetch.element;
      const outgoing = mediaRef.current;
      // Re-point the active element first, so the pause/emptied events that
      // detaching the old one emits are already filtered out as inactive.
      audioRef.current = incoming;
      mediaRef.current = incoming;
      if (outgoing && outgoing !== incoming) {
        detach(outgoing);
        spareAudioRef.current = outgoing;
      }

      releaseBlobUrl();
      if (prefetch.isBlob) blobUrlRef.current = prefetch.url;
      expiresAtRef.current = prefetch.expiresAt;
      retryRef.current = 0;

      currentRef.current = track;
      setCurrent(track);
      setArtworkUrl(prefetch.artworkUrl);
      setDuration(track.duration_seconds ?? 0);
      setPosition(0);
      setMediaKind("audio");
      setPlaying(true);
      // Autoplay policy can still refuse a fresh element; the load path is the
      // safe fallback and is exactly what used to happen here.
      attemptPlay(incoming, () => {
        void loadSource(track, true);
      });
    },
    [loadSource, releaseBlobUrl, setPlaying],
  );

  const seek = useCallback((seconds: number) => {
    const media = mediaRef.current;
    if (!media) return;
    const max =
      Number.isFinite(media.duration) && media.duration > 0
        ? media.duration
        : currentRef.current?.duration_seconds ?? 0;
    const next = Math.max(0, max > 0 ? Math.min(seconds, max) : seconds);
    try {
      media.currentTime = next;
    } catch {
      return;
    }
    setPosition(next);
  }, []);

  const advance = useCallback(
    (autoplay: boolean) => {
      const currentQueue = queueRef.current;
      if (currentQueue.length === 0) return;

      const nextTarget = nextIndex(ensureOrder(), indexRef.current);
      if (nextTarget === null) {
        // End of the queue: stop on the last item instead of looping.
        const media = mediaRef.current;
        if (media) {
          media.pause();
          setPosition(
            Number.isFinite(media.duration) && media.duration > 0
              ? media.duration
              : currentRef.current?.duration_seconds ?? 0,
          );
        }
        setPlaying(false);
        return;
      }

      retryRef.current = 0;
      // The fast path: a source resolved while the previous track played, so a
      // locked screen never has to wait for a token request to keep going.
      if (autoplay && canSwap(prefetchRef.current, nextTarget)) {
        const prefetched = takePrefetch();
        if (prefetched) {
          applyQueue(currentQueue, nextTarget);
          swapTrack(prefetched, currentQueue[nextTarget]);
          return;
        }
      }

      applyQueue(currentQueue, nextTarget);
      void loadSource(currentQueue[nextTarget], autoplay);
    },
    [
      applyQueue,
      ensureOrder,
      loadSource,
      setPlaying,
      swapTrack,
      takePrefetch,
    ],
  );

  const next = useCallback(() => {
    advance(playingRef.current);
  }, [advance]);

  const previous = useCallback(() => {
    const media = mediaRef.current;
    if (!media) return;
    // Like most players: restart the current item unless we are near its start.
    const position = orderPosition();
    if (media.currentTime > 3 || position <= 0) {
      seek(0);
      return;
    }
    const previousIndex = orderRef.current[position - 1];
    retryRef.current = 0;
    applyQueue(queueRef.current, previousIndex);
    void loadSource(queueRef.current[previousIndex], playingRef.current);
  }, [applyQueue, loadSource, orderPosition, seek]);

  const setShuffleMode = useCallback(
    (next: boolean) => {
      if (shuffleRef.current === next) return;
      shuffleRef.current = next;
      setShuffleState(next);
      // Keep the current track and re-order everything after it.
      orderRef.current = buildOrder(
        queueRef.current.length,
        indexRef.current,
        next,
      );
      clearPrefetch();
    },
    [buildOrder, clearPrefetch],
  );

  const togglePlay = useCallback(() => {
    const media = mediaRef.current;
    const track = currentRef.current;
    if (!media || !track) return;
    if (!media.paused) {
      media.pause();
      return;
    }
    if (!media.src || isExpired(expiresAtRef.current)) {
      void loadSource(track, true, media.ended ? 0 : media.currentTime || 0);
      return;
    }
    if (media.ended) seek(0);
    attemptPlay(media);
  }, [loadSource, seek]);

  const playTrack = useCallback(
    (track: Track, nextQueue?: Track[]) => {
      let resolvedQueue: Track[];
      let nextIndex: number;
      if (nextQueue && nextQueue.length > 0) {
        const found = nextQueue.findIndex((item) => item.id === track.id);
        if (found >= 0) {
          resolvedQueue = nextQueue;
          nextIndex = found;
        } else {
          resolvedQueue = [track, ...nextQueue];
          nextIndex = 0;
        }
      } else {
        resolvedQueue = [track];
        nextIndex = 0;
      }
      applyQueue(resolvedQueue, nextIndex);

      // Choosing the active track toggles it instead of restarting playback.
      if (currentRef.current?.id === track.id) {
        const media = mediaRef.current;
        if (!media) {
          retryRef.current = 0;
          void loadSource(track, true, 0);
          return;
        }
        if (!media.paused) {
          media.pause();
          return;
        }
        retryRef.current = 0;
        if (!media.src || isExpired(expiresAtRef.current)) {
          void loadSource(
            track,
            true,
            media.ended ? 0 : media.currentTime || 0,
          );
          return;
        }
        if (media.ended) seek(0);
        attemptPlay(media);
        return;
      }

      retryRef.current = 0;
      void loadSource(track, true, 0);
    },
    [applyQueue, loadSource, seek],
  );

  const setVolume = useCallback((value: number) => {
    const nextVolume = Math.max(0, Math.min(1, value));
    volumeRef.current = nextVolume;
    setVolumeState(nextVolume);
    if (audioRef.current) audioRef.current.volume = nextVolume;
    if (videoRef.current) videoRef.current.volume = nextVolume;
    if (spareAudioRef.current) spareAudioRef.current.volume = nextVolume;
  }, []);

  /**
   * Metadata-only update: the current item and any queue copies get the new
   * title/artist/album/cover, while the element, its source, the position and
   * the playing state are left exactly as they were.
   */
  const updateTrack = useCallback((track: Track) => {
    const previous = currentRef.current;
    if (previous?.id === track.id) {
      currentRef.current = track;
      setCurrent(track);
      // `artworkUrl` is the signed thumbnail resolved when the source loaded.
      // Only replace it when the edited track actually supplies artwork, so
      // clearing a cover never blanks the mini/maximized player.
      const artwork = track.cover_url ?? track.thumbnail_url ?? null;
      if (artwork) setArtworkUrl(artwork);
    }

    if (queueRef.current.some((item) => item.id === track.id)) {
      const nextQueue = queueRef.current.map((item) =>
        item.id === track.id ? track : item,
      );
      queueRef.current = nextQueue;
      setQueue(nextQueue);
    }
  }, []);

  const close = useCallback(() => {
    loadIdRef.current += 1;
    clearPrefetch();
    resetMedia();
    currentRef.current = null;
    retryRef.current = 0;
    setCurrent(null);
    setArtworkUrl(null);
    setMediaKind(null);
    applyQueue([], 0);
    setPlaying(false);
    setPosition(0);
    setDuration(0);
  }, [applyQueue, clearPrefetch, resetMedia, setPlaying]);

  /** Retry once after a media error, refreshing the signed URL. */
  const handleError = useCallback(() => {
    const track = currentRef.current;
    const media = mediaRef.current;
    if (!track || !media) return;

    const shouldResume = playingRef.current;
    setPlaying(false);
    if (retryRef.current >= 1) return;
    retryRef.current += 1;
    void loadSource(track, shouldResume, media.currentTime || 0);
  }, [loadSource, setPlaying]);

  // Keep the event handlers current without re-creating the media elements.
  endedRef.current = () => advance(true);
  errorRef.current = handleError;
  canPlayRef.current = () => {
    retryRef.current = 0;
  };
  prefetchNextRef.current = prefetchNext;

  // Publish the track and the position so the OS keeps the page alive and shows
  // lock-screen controls. The position tick also keeps `seekto` accurate.
  useEffect(() => {
    syncMediaSession({
      track: current,
      artworkUrl,
      playing: isPlaying,
      position,
      duration,
    });
  }, [artworkUrl, current, duration, isPlaying, position]);

  useEffect(
    () =>
      bindMediaSessionActions({
        play: togglePlay,
        pause: () => {
          mediaRef.current?.pause();
        },
        previous,
        next,
        seek,
      }),
    [next, previous, seek, togglePlay],
  );

  useEffect(() => {
    const audio = getAudio();
    const video = getVideo();
    const spare = getSpareAudio();
    audio.volume = volumeRef.current;
    video.volume = volumeRef.current;
    spare.volume = volumeRef.current;
    setVideoElement(video);

    const onTimeUpdate = (event: Event) => {
      const media = event.currentTarget;
      if (media !== mediaRef.current) return;
      const element = media as HTMLMediaElement;
      setPosition(element.currentTime || 0);
      if (shouldPrefetch(element.duration - element.currentTime)) {
        prefetchNextRef.current();
      }
    };
    const onDurationChange = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      const media = event.currentTarget as HTMLMediaElement;
      setDuration(
        Number.isFinite(media.duration) && media.duration > 0
          ? media.duration
          : currentRef.current?.duration_seconds ?? 0,
      );
    };
    const onPlay = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      setPlaying(true);
    };
    const onPause = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      setPlaying(false);
    };
    const onEnded = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      endedRef.current();
    };
    const onError = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      errorRef.current();
    };
    const onCanPlay = (event: Event) => {
      if (event.currentTarget !== mediaRef.current) return;
      canPlayRef.current();
    };

    const elements = [audio, video, spare];
    for (const element of elements) {
      element.addEventListener("timeupdate", onTimeUpdate);
      element.addEventListener("loadedmetadata", onDurationChange);
      element.addEventListener("durationchange", onDurationChange);
      element.addEventListener("play", onPlay);
      element.addEventListener("pause", onPause);
      element.addEventListener("ended", onEnded);
      element.addEventListener("error", onError);
      element.addEventListener("canplay", onCanPlay);
    }

    return () => {
      for (const element of elements) {
        element.removeEventListener("timeupdate", onTimeUpdate);
        element.removeEventListener("loadedmetadata", onDurationChange);
        element.removeEventListener("durationchange", onDurationChange);
        element.removeEventListener("play", onPlay);
        element.removeEventListener("pause", onPause);
        element.removeEventListener("ended", onEnded);
        element.removeEventListener("error", onError);
        element.removeEventListener("canplay", onCanPlay);
        element.pause();
        element.removeAttribute("src");
        element.load();
      }
      mediaRef.current = null;
      audioRef.current = null;
      videoRef.current = null;
      spareAudioRef.current = null;
      clearPrefetch();
      releaseBlobUrl();
      loadIdRef.current += 1;
    };
  }, [
    clearPrefetch,
    getAudio,
    getSpareAudio,
    getVideo,
    releaseBlobUrl,
    setPlaying,
  ]);

  const value = useMemo<PlayerContextValue>(
    () => ({
      current,
      queue,
      index,
      shuffle,
      hasNext:
        queue.length > 0 &&
        (shuffle
          ? orderRef.current.indexOf(index) + 1 < orderRef.current.length
          : index < queue.length - 1),
      isPlaying,
      position,
      duration,
      artworkUrl,
      volume,
      mediaKind,
      videoElement,
      playTrack,
      togglePlay,
      next,
      previous,
      setShuffle: setShuffleMode,
      seek,
      setVolume,
      updateTrack,
      close,
    }),
    [
      artworkUrl,
      close,
      current,
      duration,
      index,
      isPlaying,
      mediaKind,
      next,
      playTrack,
      position,
      previous,
      queue,
      seek,
      setShuffleMode,
      setVolume,
      shuffle,
      togglePlay,
      updateTrack,
      videoElement,
      volume,
    ],
  );

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const value = useContext(PlayerContext);
  if (!value) {
    throw new Error("usePlayer must be used inside a PlayerProvider");
  }
  return value;
}
