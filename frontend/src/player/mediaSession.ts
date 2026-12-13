import type { Track } from "../types/v2";

/** What the lock screen should show and scan for the current track. */
export interface MediaSessionState {
  track: Track | null;
  artworkUrl: string | null;
  playing: boolean;
  position: number;
  duration: number;
}

/** What the lock-screen buttons should do. */
export interface MediaSessionHandlers {
  play(): void;
  pause(): void;
  previous(): void;
  next(): void;
  seek(seconds: number): void;
}

/** Default skip distance for `seekbackward` / `seekforward`, in seconds. */
const SKIP_SECONDS = 10;

/**
 * Last position the provider reported.
 *
 * `seekbackward` and `seekforward` arrive as relative offsets, while the
 * player's `seek` takes an absolute position, so the module remembers the last
 * synced position to translate between the two.
 */
let lastPosition = 0;

/** Identity of the current metadata, to avoid rebuilding it on every tick. */
let lastMetadataKey = "";

/** Whether the browser exposes the Media Session API at all. */
function mediaSession(): MediaSession | null {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
    return null;
  }
  return navigator.mediaSession;
}

/**
 * Publish playback state to the OS.
 *
 * This is the signal that keeps a locked page alive while audio plays and puts
 * the current track on the lock screen. Every browser call sits in its own
 * `try`/`catch`: Safari throws for an inconsistent position state, and playback
 * must never depend on the OS accepting the metadata.
 */
export function syncMediaSession(state: MediaSessionState): void {
  const session = mediaSession();
  if (!session) return;

  const { track, artworkUrl } = state;
  const metadataKey = track
    ? [track.id, track.title, track.artist, track.album, artworkUrl ?? ""].join(
        "\u0000",
      )
    : "";

  if (metadataKey !== lastMetadataKey) {
    lastMetadataKey = metadataKey;
    try {
      session.metadata = track
        ? new MediaMetadata({
            title: track.title,
            artist: track.artist,
            album: track.album,
            artwork: artworkUrl ? [{ src: artworkUrl }] : [],
          })
        : null;
    } catch {
      // Without metadata the platform simply shows no track details.
    }
  }

  try {
    session.playbackState = state.playing ? "playing" : "paused";
  } catch {
    // Older browsers expose the property but reject the assignment.
  }

  if (Number.isFinite(state.position)) lastPosition = state.position;

  try {
    if (!track || !Number.isFinite(state.duration) || state.duration <= 0) {
      // No trustworthy duration yet: clear whatever was set before.
      session.setPositionState();
    } else {
      session.setPositionState({
        duration: state.duration,
        position: Math.min(
          Math.max(0, Number.isFinite(state.position) ? state.position : 0),
          state.duration,
        ),
        playbackRate: 1,
      });
    }
  } catch {
    // An out-of-range position only costs the scrubber its accuracy.
  }
}

/**
 * Route the lock-screen and headset buttons into the player.
 *
 * Returns the cleanup that clears every handler. Each registration is guarded
 * because older Safari throws on actions it does not support yet.
 */
export function bindMediaSessionActions(
  handlers: MediaSessionHandlers,
): () => void {
  const session = mediaSession();
  if (!session) return () => {};

  const bind = (
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null,
  ) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      // Unsupported action on this browser: the button stays inert.
    }
  };

  const skip = (delta: number) => {
    handlers.seek(Math.max(0, lastPosition + delta));
  };

  bind("play", () => handlers.play());
  bind("pause", () => handlers.pause());
  bind("previoustrack", () => handlers.previous());
  bind("nexttrack", () => handlers.next());
  bind("seekto", (details) => {
    if (typeof details.seekTime === "number") handlers.seek(details.seekTime);
  });
  bind("seekbackward", (details) => {
    skip(-(details.seekOffset ?? SKIP_SECONDS));
  });
  bind("seekforward", (details) => {
    skip(details.seekOffset ?? SKIP_SECONDS);
  });

  return () => {
    lastMetadataKey = "";
    for (const action of [
      "play",
      "pause",
      "previoustrack",
      "nexttrack",
      "seekto",
      "seekbackward",
      "seekforward",
    ] as MediaSessionAction[]) {
      bind(action, null);
    }
  };
}
