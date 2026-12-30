import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { isHttpUrl } from "../lib/search";
import { usePlayer } from "../player/PlayerProvider";
import type { SearchResult } from "../types/v2";
import Icon from "./Icon";
import IconButton from "./IconButton";

interface YouTubePreviewDialogProps {
  /** The result to preview; null closes the dialog. */
  result: SearchResult | null;
  onClose: () => void;
}

const FOCUSABLE =
  'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

interface YTPlayerLike {
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      playerVars: Record<string, number>;
      events: Record<string, (event: { data: number }) => void>;
    },
  ) => YTPlayerLike;
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

/** Load the YouTube IFrame API once and resolve when `YT.Player` exists. */
function loadYouTubeIframeAPI(): Promise<YTNamespace> {
  if (apiPromise) return apiPromise;
  const promise = new Promise<YTNamespace>((resolve, reject) => {
    if (window.YT?.Player) {
      resolve(window.YT);
      return;
    }
    const previous = window.onYouTubeIframeAPIReady;
    const script = document.createElement("script");
    // Both failure paths clean up after themselves so a retry starts fresh.
    const fail = (error: Error) => {
      script.remove();
      window.onYouTubeIframeAPIReady = previous;
      reject(error);
    };
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
      else fail(new Error("YouTube IFrame API loaded without YT.Player"));
    };
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => fail(new Error("Could not load the YouTube player"));
    document.head.appendChild(script);
  });
  apiPromise = promise;
  // A transient network failure must not poison every future preview: drop
  // the rejected promise so the next mount retries the load.
  promise.catch(() => {
    if (apiPromise === promise) apiPromise = null;
  });
  return promise;
}

/**
 * YouTube preview dialog (#54).
 *
 * Plays the video in YouTube's own player, starting immediately, and pauses
 * our player while it is open (no auto-resume on close). If the embed is
 * refused or the API cannot load, the dialog shows the blocked message and the
 * "open on YouTube" escape hatch instead of a black rectangle.
 */
export default function YouTubePreviewDialog({
  result,
  onClose,
}: YouTubePreviewDialogProps) {
  const { t } = useI18n();
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const playerRef = useRef<YTPlayerLike | null>(null);
  const [blocked, setBlocked] = useState(false);
  const ourPlayer = usePlayer();
  const ourPlayerRef = useRef(ourPlayer);
  ourPlayerRef.current = ourPlayer;

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const open = result !== null;
  const videoId = result?.video_id ?? "";

  // Pause our own player while the preview is open; never auto-resume.
  useEffect(() => {
    if (!open) return;
    const player = ourPlayerRef.current;
    if (player.isPlaying) player.togglePlay();
  }, [open]);

  // Mount the YouTube player for the current video.
  useEffect(() => {
    if (!open || !videoId) return;
    setBlocked(false);
    let cancelled = false;
    loadYouTubeIframeAPI()
      .then((YT) => {
        if (cancelled || !mountRef.current) return;
        playerRef.current = new YT.Player(mountRef.current, {
          videoId,
          playerVars: { autoplay: 1, rel: 0 },
          events: {
            // Any player error means the preview cannot play: tear the
            // player down and show the fallback message rather than a black
            // rectangle.
            onError: () => {
              playerRef.current?.destroy();
              playerRef.current = null;
              setBlocked(true);
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) setBlocked(true);
      });
    return () => {
      cancelled = true;
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [open, videoId]);

  // Focus trap, Escape to close and focus restoration, as in the other dialogs.
  useEffect(() => {
    if (!open) return;
    restoreRef.current = document.activeElement as HTMLElement | null;

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable =
        dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKey);
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      restoreRef.current?.focus?.();
    };
  }, [open]);

  if (!open || !result) return null;

  const title = result.title?.trim() || t("search.untitled");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim/32 p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex w-full max-w-3xl flex-col rounded-xl bg-surface-container-high text-on-surface shadow-elevation-3 focus:outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start gap-2 p-4 pb-2 sm:p-6 sm:pb-3">
          <h2
            id={titleId}
            className="min-w-0 flex-1 text-title-large text-on-surface"
          >
            {title}
          </h2>
          <IconButton label={t("common.close")} onClick={onClose}>
            <Icon name="close" className="text-[20px]" />
          </IconButton>
        </div>

        <div className="px-4 pb-4 sm:px-6 sm:pb-6">
          {/* The mount node is never conditionally removed or re-attributed:
              the IFrame API replaces it with an <iframe> in the real DOM, and
              React removing or updating that exact node would crash. The
              blocked fallback is a sibling; visibility is toggled on the
              wrapper, which React owns outright. */}
          <div className={blocked ? "hidden" : ""}>
            <div
              ref={mountRef}
              className="aspect-video w-full rounded-lg bg-black"
            />
          </div>
          {blocked ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-lg bg-surface-container p-6 text-center">
              <Icon
                name="block"
                className="text-[32px] text-on-surface-variant"
              />
              <p className="text-body-medium text-on-surface-variant">
                {t("search.previewBlocked")}
              </p>
            </div>
          ) : null}
          <p className="mt-3 text-body-small text-on-surface-variant">
            {t("search.previewNote")}
          </p>
          {isHttpUrl(result.webpage_url) ? (
            <a
              href={result.webpage_url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-full border border-outline px-4 py-2 text-label-large text-on-surface-variant hover:bg-on-surface/8 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Icon name="open_in_new" className="text-[18px]" />
              {t("search.openOnYouTube")}
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}
