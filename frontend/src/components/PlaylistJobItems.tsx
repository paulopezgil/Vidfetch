import { useCallback, useEffect, useState } from "react";
import type { PlaylistItemV2 } from "../types/v2";
import { formatDuration } from "../lib";
import { getPlaylist } from "../lib/api";
import { useI18n } from "../i18n";
import Button from "./Button";
import Icon from "./Icon";
import Spinner from "./Spinner";
import StatusChip from "./StatusChip";

/** Loads a playlist's items; the default talks to `GET /api/playlists/{id}`. */
export type PlaylistItemsLoader = (
  playlistId: string,
) => Promise<PlaylistItemV2[]>;

async function loadPlaylistItems(
  playlistId: string,
): Promise<PlaylistItemV2[]> {
  const detail = await getPlaylist(playlistId);
  return Array.isArray(detail.items) ? detail.items : [];
}

interface PlaylistJobItemsProps {
  /** The playlist the job downloaded; nothing renders without one. */
  playlistId: string | null;
  /** Retry one item, shown only on an item that failed. */
  onRetryItem?: (item: PlaylistItemV2) => void | Promise<void>;
  /** Injection point for tests and offline previews. */
  loadItems?: PlaylistItemsLoader;
  /** Items to show without fetching; used by tests and static previews. */
  initialItems?: PlaylistItemV2[];
}

/**
 * The item list behind a playlist download in the Downloads tab.
 *
 * It reads the playlist itself rather than the per-item job rows: the playlist
 * keeps one row per position (ready, failed, waiting) even after several runs,
 * which is what the user wants to see next to the tally on the card.
 */
export default function PlaylistJobItems({
  playlistId,
  onRetryItem,
  loadItems = loadPlaylistItems,
  initialItems,
}: PlaylistJobItemsProps) {
  const { t } = useI18n();
  const [items, setItems] = useState<PlaylistItemV2[] | null>(
    initialItems ?? null,
  );
  const [error, setError] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!playlistId) return;
    try {
      setItems(await loadItems(playlistId));
      setError(false);
    } catch {
      setError(true);
    }
  }, [playlistId, loadItems]);

  useEffect(() => {
    if (initialItems) return;
    void load();
  }, [load, initialItems]);

  const handleRetry = useCallback(
    async (item: PlaylistItemV2) => {
      if (!onRetryItem || retrying) return;
      setRetrying(item.id);
      try {
        await onRetryItem(item);
        // The retry is a fresh download of that song, so the row keeps its
        // status until the playlist itself runs again; reloading keeps the
        // list honest instead of leaving a button that looks unimplemented.
        await load();
      } finally {
        setRetrying(null);
      }
    },
    [load, onRetryItem, retrying],
  );

  if (error) {
    return (
      <p className="mt-3 text-body-small text-error">{t("job.itemsFailed")}</p>
    );
  }

  if (items === null) {
    return (
      <p className="mt-3 flex items-center gap-2 text-body-small text-on-surface-variant">
        <Spinner className="text-[16px]" /> {t("job.itemsLoading")}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <p className="mt-3 text-body-small text-on-surface-variant">
        {t("job.itemsEmpty")}
      </p>
    );
  }

  return (
    <ul className="mt-3 space-y-1 border-t border-outline-variant pt-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1"
        >
          <span className="w-6 shrink-0 text-end text-label-medium tabular-nums text-on-surface-variant">
            {item.position}
          </span>
          <span className="min-w-0 flex-1 truncate text-body-small text-on-surface">
            {item.title}
          </span>
          {item.duration_seconds ? (
            <span className="shrink-0 text-label-medium tabular-nums text-on-surface-variant">
              {formatDuration(item.duration_seconds)}
            </span>
          ) : null}
          <StatusChip status={item.status} />
          {item.status === "failed" && onRetryItem && item.source_url ? (
            <Button
              variant="text"
              size="sm"
              onClick={() => void handleRetry(item)}
              disabled={retrying !== null}
              aria-label={t("job.retryItemAria", { title: item.title })}
            >
              {retrying === item.id ? (
                <Spinner className="text-[16px]" />
              ) : (
                <Icon name="refresh" className="text-[16px]" />
              )}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
