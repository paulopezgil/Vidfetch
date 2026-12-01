import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Track } from "../types/v2";
import { formatBytes, formatDate } from "../lib";
import { intlLocale, useI18n } from "../i18n";
import { formatLabel } from "../lib/formats";
import { listTracks, removeFromLibrary } from "../lib/api";
import {
  extensionOf,
  groupTracksByDay,
  mediaTypeFor,
} from "../lib/trackDisplay";
import Thumbnail from "../components/Thumbnail";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import IconButton from "../components/IconButton";
import Icon from "../components/Icon";
import Card from "../components/Card";
import Spinner from "../components/Spinner";
import ConfirmDialog from "../components/ConfirmDialog";
import Menu from "../components/Menu";
import NowPlayingIndicator from "../components/NowPlayingIndicator";
import AddToPlaylistDialog from "../components/AddToPlaylistDialog";
import TrackEditDialog from "../components/TrackEditDialog";
import Button from "../components/Button";
import StatusChip from "../components/StatusChip";
import OfflineButton from "../components/OfflineButton";
import { useToast } from "../components/Toast";
import { useDownloads } from "../downloads/DownloadsProvider";
import { startDeviceTransfer } from "../downloads/transfers";
import TransferProgressInline from "../components/TransferProgressInline";
import { useMediaToken } from "../lib/useMediaToken";
import { usePlayer } from "../player/PlayerProvider";

/** Which half of the library this page renders. */
export type LibraryKind = "audio" | "video";

type SortMode = "downloaded" | "title";

const PAGE = 20;
const SORT_STORAGE_KEY = "vidfetch.librarySort";

interface LibraryGroup {
  key: string;
  label: string | null;
  items: Track[];
}

/** Restore the shared sort preference; a bad store falls back to newest first. */
function initialSort(): SortMode {
  try {
    return window.localStorage.getItem(SORT_STORAGE_KEY) === "title"
      ? "title"
      : "downloaded";
  } catch {
    return "downloaded";
  }
}

export default function Library({
  kind,
  embedded = false,
}: {
  kind: LibraryKind;
  /** Renders inside the Biblioteca hub, which owns the page padding. */
  embedded?: boolean;
}) {
  const toast = useToast();
  const { t } = useI18n();
  const { jobs } = useDownloads();
  const { updateTrack } = usePlayer();
  const [items, setItems] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<SortMode>(initialSort);
  /** Trimmed query shared through the URL (`?q=`), set by the library hub. */
  const [searchParams] = useSearchParams();
  const query = (searchParams.get("q") ?? "").trim();
  const [pendingDelete, setPendingDelete] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [editing, setEditing] = useState<Track | null>(null);
  const [addTarget, setAddTarget] = useState<Track | null>(null);

  const searchActive = query.length > 0;
  const noun = kind === "audio" ? t("library.songs") : t("library.videos");
  const nounSingular =
    kind === "audio" ? t("library.songOne") : t("library.videoOne");

  // A new search always starts from the first page. Adjusting the state during
  // render avoids one fetch with the new query and the previous offset.
  const previousQueryRef = useRef(query);
  if (previousQueryRef.current !== query) {
    previousQueryRef.current = query;
    setOffset(0);
  }

  const changeSort = useCallback(
    (next: SortMode) => {
      if (next === sort) return;
      setSort(next);
      setOffset(0);
      try {
        window.localStorage.setItem(SORT_STORAGE_KEY, next);
      } catch {
        // A blocked localStorage still keeps the in-memory preference.
      }
    },
    [sort],
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const trackPage = await listTracks({
        limit: PAGE,
        offset,
        q: query || undefined,
        sort,
        kind,
      });
      setItems(trackPage.items);
      setTotal(trackPage.total);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t(
              kind === "audio"
                ? "library.loadFailedSongs"
                : "library.loadFailedVideos",
            ),
      );
    } finally {
      setLoading(false);
    }
  }, [kind, offset, query, sort, t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Reload the tracks whenever a download reaches `ready`, so the new asset
  // appears without a manual refresh. Keep polling updates from causing a
  // reload on every tick by comparing the set of ready jobs.
  const readySignature = useMemo(
    () =>
      jobs
        .filter((job) => job.status === "ready")
        .map((job) => `${job.id}:${job.asset_id ?? ""}`)
        .sort()
        .join("|"),
    [jobs],
  );
  const previousReadyRef = useRef(readySignature);
  useEffect(() => {
    if (previousReadyRef.current === readySignature) return;
    previousReadyRef.current = readySignature;
    void refresh();
  }, [readySignature, refresh]);

  async function confirmDelete() {
    if (!pendingDelete) return;
    try {
      await removeFromLibrary(pendingDelete.id);
      toast(t("library.removed"), "success");
      setPendingDelete(null);
      // Removing the last item on a page would leave the offset past the end.
      if (items.length === 1 && offset > 0) {
        setOffset(Math.max(0, offset - PAGE));
      } else {
        await refresh();
      }
    } catch (e) {
      toast(
        e instanceof Error ? e.message : t("library.removeFailed"),
        "error",
      );
    }
  }

  const handleTrackSaved = useCallback(
    (updated: Track) => {
      // Update the row immediately, then reload so totals and signed cover
      // URLs come from the API.
      setItems((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      // Keep the docked/full-screen player in step when this row is playing.
      updateTrack(updated);
      toast(t("library.trackUpdated"), "success");
      void refresh();
    },
    [refresh, t, toast, updateTrack],
  );

  // The API already restricts the page and its total to this media kind, so
  // only the user-visible title order is applied here. Filtering again could
  // hide items the server counted and break the page totals.
  const visibleTracks = useMemo(() => {
    if (sort === "title") {
      return [...items].sort((a, b) =>
        a.title.localeCompare(b.title, intlLocale(), { sensitivity: "base" }),
      );
    }
    return items;
  }, [items, sort]);

  // Newest-first keeps the familiar Avui/Ahir/date sections. A–Z is one flat
  // list without day headings.
  const groups = useMemo<LibraryGroup[]>(() => {
    if (sort === "title") {
      return [{ key: "title", label: null, items: visibleTracks }];
    }
    return groupTracksByDay(visibleTracks);
  }, [sort, visibleTracks]);

  const isEmpty = visibleTracks.length === 0;
  const sortLabel =
    sort === "title"
      ? t("library.sortTitle")
      : t("library.sortDownloaded");
  const containerClass = embedded
    ? "w-full space-y-6"
    : "mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8";

  return (
    <div className={containerClass}>
      {error ? <ErrorBanner message={error} onRetry={refresh} /> : null}

      <div className="flex items-center justify-end gap-2">
        <Menu
          label={t("library.sortBy", { label: sortLabel })}
          icon="sort"
          disabled={loading}
          actions={[
            {
              id: "downloaded",
              label: t("library.sortDownloaded"),
              icon: "calendar_today",
              selected: sort === "downloaded",
              onSelect: () => changeSort("downloaded"),
            },
            {
              id: "title",
              label: t("library.sortTitle"),
              icon: "sort_by_alpha",
              selected: sort === "title",
              onSelect: () => changeSort("title"),
            },
          ]}
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-3 py-20 text-body-medium text-on-surface-variant">
          <Spinner />{" "}
          {kind === "audio"
            ? t("library.loadingSongs")
            : t("library.loadingVideos")}
        </div>
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} className="space-y-2">
              {group.label ? (
                <h2 className="px-1 text-title-medium text-on-surface">
                  {group.label}
                </h2>
              ) : null}
              <Card
                variant="outlined"
                className="divide-y divide-outline-variant overflow-hidden"
              >
                {group.items.map((item) => (
                  <FileRow
                    key={item.job_id}
                    item={item}
                    queue={group.items}
                    onEdit={() => setEditing(item)}
                    onAddToPlaylist={() => setAddTarget(item)}
                    onDelete={() =>
                      setPendingDelete({
                        id: item.job_id,
                        label: item.title,
                      })
                    }
                  />
                ))}
              </Card>
            </section>
          ))}

          {!error && isEmpty ? (
            searchActive ? (
              <EmptyState
                icon="search_off"
                title={t("library.searchEmptyTitle")}
                description={t("library.searchEmptyBody", {
                  item: nounSingular,
                  query,
                })}
              />
            ) : (
              <EmptyState
                icon={kind === "audio" ? "music_note" : "movie"}
                title={t(
                  kind === "audio"
                    ? "library.emptyTitleSongs"
                    : "library.emptyTitleVideos",
                )}
                description={
                  t(
                    kind === "audio"
                      ? "library.emptyBodySongs"
                      : "library.emptyBodyVideos",
                  )
                }
              />
            )
          ) : null}

          {total > PAGE ? (
            <div className="flex items-center justify-between text-body-medium text-on-surface-variant">
              <span>
                {t("library.pageRange", {
                  from: offset + 1,
                  to: Math.min(offset + PAGE, total),
                  total,
                })}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outlined"
                  size="sm"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - PAGE))}
                >
                  {t("common.previous")}
                </Button>
                <Button
                  variant="outlined"
                  size="sm"
                  disabled={offset + PAGE >= total}
                  onClick={() => setOffset(offset + PAGE)}
                >
                  {t("common.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={t("library.removeTitle")}
        message={
          <>
            {t("library.removeBodyPrefix")}
            <span className="font-medium text-on-surface">
              {pendingDelete?.label}
            </span>
            {t("library.removeBodySuffix", { items: noun })}
          </>
        }
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />

      <TrackEditDialog
        open={editing !== null}
        track={editing}
        onClose={() => setEditing(null)}
        onSaved={handleTrackSaved}
      />

      <AddToPlaylistDialog
        open={addTarget !== null}
        track={addTarget}
        onClose={() => setAddTarget(null)}
      />
    </div>
  );
}

function FileRow({
  item,
  queue,
  onDelete,
  onEdit,
  onAddToPlaylist,
}: {
  item: Track;
  /** Visible rows that form the play queue for this section. */
  queue: Track[];
  onDelete: () => void;
  onEdit: () => void;
  onAddToPlaylist: () => void;
}) {
  const toast = useToast();
  const { t } = useI18n();
  const { current, isPlaying, playTrack, togglePlay } = usePlayer();
  const playerActive = current?.id === item.id;
  const playerPlaying = playerActive && isPlaying;
  const mediaType = mediaTypeFor(item);
  const icon = mediaType === "audio" ? "music_note" : "movie";
  const { token, refresh: refreshToken } = useMediaToken(item.asset_id);
  const [downloading, setDownloading] = useState(false);
  const ext = extensionOf(item);
  const credit = [item.artist, item.album]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .join(" · ");

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    try {
      // Never reuse a thumbnail token for a download: tokens are short-lived.
      const fresh = await refreshToken();
      if (!fresh) {
        toast(t("transfers.prepareFailed"), "error");
        return;
      }
      startDeviceTransfer({
        assetId: item.asset_id,
        title: item.title,
        extension: ext,
        kind: mediaType,
      });
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 p-4">
      <Thumbnail
        src={
          item.cover_url ??
          item.thumbnail_url ??
          token?.thumbnail_url ??
          null
        }
        icon={icon}
        className="aspect-video w-20"
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="truncate text-title-small text-on-surface">
            {item.title}
          </p>
          {playerActive ? (
            <NowPlayingIndicator />
          ) : item.status !== "ready" ? (
            <StatusChip status={item.status} />
          ) : null}
        </div>
        <p className="mt-0.5 text-body-small text-on-surface-variant">
          {formatBytes(item.file_size_bytes ?? 0)} ·{" "}
          {(ext || t("common.file")).toUpperCase()} ·{" "}
          {credit ? `${credit} · ` : ""}
          {formatLabel(item.format_selector)} · {formatDate(item.downloaded_at)}
        </p>
      </div>
      <div className="flex w-full min-w-0 items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
        <div className="flex min-w-0 items-center gap-1.5">
          <IconButton
            variant={playerActive ? "filled" : "tonal"}
            label={playerPlaying ? t("common.pause") : t("common.play")}
            onClick={() =>
              playerActive ? togglePlay() : playTrack(item, queue)
            }
          >
            <Icon
              name={playerPlaying ? "pause" : "play_arrow"}
              className="text-[20px]"
            />
          </IconButton>
          <OfflineButton
            assetId={item.asset_id}
            title={item.title}
            kind={mediaType === "audio" ? "audio" : "video"}
          />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Menu
            label={t("common.moreActions")}
            actions={[
              {
                id: "download",
                label: t("common.downloadFile"),
                icon: "download",
                onSelect: () => void handleDownload(),
              },
              {
                id: "add-to-playlist",
                label: t("addToPlaylist.title"),
                icon: "playlist_add",
                onSelect: onAddToPlaylist,
              },
              {
                id: "edit",
                label: t("common.editDetails"),
                icon: "edit",
                onSelect: onEdit,
              },
              {
                id: "delete",
                label: t("userPlaylist.removeFromPlaylist"),
                icon: "delete",
                danger: true,
                onSelect: onDelete,
              },
            ]}
          />
        </div>
      </div>
      <TransferProgressInline assetId={item.asset_id} />
    </div>
  );
}
