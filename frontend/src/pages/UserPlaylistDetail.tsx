import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type {
  Track,
  UserPlaylist,
  UserPlaylistDetail as UserPlaylistDetailData,
} from "../types/v2";
import { formatDuration } from "../lib";
import { translate, useI18n } from "../i18n";
import {
  deleteUserPlaylist,
  getMediaToken,
  getUserPlaylist,
  removeUserPlaylistTrack,
  reorderUserPlaylistTracks,
} from "../lib/api";
import Button from "../components/Button";
import Card from "../components/Card";
import ConfirmDialog from "../components/ConfirmDialog";
import EmptyState from "../components/EmptyState";
import Icon from "../components/Icon";
import Menu from "../components/Menu";
import NowPlayingIndicator from "../components/NowPlayingIndicator";
import { useOfflineMenuAction } from "../components/useOfflineMenuAction";
import OfflineAllButton from "../components/OfflineAllButton";
import PlaylistCollage from "../components/PlaylistCollage";
import PlaylistDialog from "../components/PlaylistDialog";
import SharePlaylistDialog from "../components/SharePlaylistDialog";
import Spinner from "../components/Spinner";
import Thumbnail from "../components/Thumbnail";
import TrackEditDialog from "../components/TrackEditDialog";
import { useToast } from "../components/Toast";
import { useMediaToken } from "../lib/useMediaToken";
import { extensionOf, mediaTypeFor } from "../lib/trackDisplay";
import { startDeviceTransfer } from "../downloads/transfers";
import TransferProgressInline from "../components/TransferProgressInline";
import { usePlayer } from "../player/PlayerProvider";
import { setActivePlaylistTitle } from "../navigation";
import { isOffline } from "../offline/status";
import type { OfflineBatchItem } from "../offline/batch";

function trackIcon(track: Track): string {
  const mediaType = mediaTypeFor(track);
  if (mediaType === "audio") return "music_note";
  if (mediaType === "image") return "image";
  return "movie";
}

function trackCredit(track: Track): string {
  return [track.artist, track.album]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .join(" · ");
}

/** An older cached payload may not carry an `items` array at all. */
function normalizeDetail(
  detail: UserPlaylistDetailData,
): UserPlaylistDetailData {
  return {
    ...detail,
    items: Array.isArray(detail.items) ? detail.items : [],
  };
}

/** Curated playlist detail with ordering, playback and membership actions. */
export default function UserPlaylistDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { t } = useI18n();
  const { playTrack, updateTrack } = usePlayer();
  const [detail, setDetail] = useState<UserPlaylistDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await getUserPlaylist(id);
      setDetail(normalizeDetail(next));
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : t("playlistDetail.loadFailed"),
      );
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    setLoading(true);
    setDetail(null);
    void refresh();
  }, [refresh]);

  // Publish the playlist name for the top app bar title.
  useEffect(() => {
    setActivePlaylistTitle(null);
  }, [id]);
  useEffect(() => {
    setActivePlaylistTitle(detail?.name ?? null);
  }, [detail]);
  useEffect(() => () => setActivePlaylistTitle(null), []);

  // The playlist's rows as the bulk offline action sees them. Every row is
  // passed, including an image (no listening copy to cache) and a track with
  // no asset yet, so the button can tell "all cached" from "some missing".
  const offlineItems = useMemo<OfflineBatchItem[]>(
    () =>
      (detail?.items ?? []).map((track) => ({
        assetId: mediaTypeFor(track) === "image" ? null : track.asset_id,
        title: track.title,
        kind: mediaTypeFor(track) === "video" ? "video" : "audio",
      })),
    [detail?.items],
  );

  const handleSaved = useCallback(
    (playlist: UserPlaylist, options?: { queued?: boolean }) => {
      setDetail((prev) =>
        prev && prev.id === playlist.id ? { ...prev, ...playlist } : prev,
      );
      toast(
        options?.queued
          ? translate("offline.queuedMutation")
          : t("userPlaylist.updated"),
        options?.queued ? "info" : "success",
      );
    },
    [t, toast],
  );

  const handleTrackSaved = useCallback(
    (updated: Track) => {
      // Swap the row in place; ordering and membership stay as they are.
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : prev,
      );
      updateTrack(updated);
      toast(t("library.trackUpdated"), "success");
    },
    [t, toast, updateTrack],
  );

  const confirmDelete = useCallback(async () => {
    if (!detail || deleting) return;
    setDeleting(true);
    try {
      // Only the curated playlist rows are removed; tracks stay in the library.
      const result = await deleteUserPlaylist(detail.id);
      toast(
        result.queued ? result.message : t("playlistDetail.deleted"),
        result.queued ? "info" : "success",
      );
      setDeleteOpen(false);
      navigate("/playlists");
    } catch (e) {
      toast(
        e instanceof Error
          ? e.message
          : t("playlistDetail.deleteFailed"),
        "error",
      );
    } finally {
      setDeleting(false);
    }
  }, [deleting, detail, navigate, t, toast]);

  const removeTrack = useCallback(
    async (track: Track) => {
      if (!detail || removingId || reordering) return;
      setRemovingId(track.id);
      try {
        const result = await removeUserPlaylistTrack(detail.id, track.id);
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.filter((item) => item.id !== track.id),
                track_count: Math.max(0, prev.track_count - 1),
              }
            : prev,
        );
        toast(
          result.queued ? result.message : t("userPlaylist.removedTrack"),
          result.queued ? "info" : "success",
        );
      } catch (e) {
        toast(
          e instanceof Error
            ? e.message
            : t("userPlaylist.removeFailed"),
          "error",
        );
      } finally {
        setRemovingId(null);
      }
    },
    [detail, removingId, reordering, toast],
  );

  const move = useCallback(
    async (index: number, delta: number) => {
      if (!detail || reordering || removingId) return;
      const target = index + delta;
      if (target < 0 || target >= detail.items.length) return;

      const nextItems = [...detail.items];
      const [moved] = nextItems.splice(index, 1);
      if (!moved) return;
      nextItems.splice(target, 0, moved);

      // Reorder optimistically, then persist the full id list. A queued result
      // keeps the local order; a failure reloads the server order instead of
      // leaving the UI out of sync.
      const previous = detail;
      setDetail({ ...detail, items: nextItems });
      setReordering(true);
      try {
        const result = await reorderUserPlaylistTracks(
          detail.id,
          nextItems.map((item) => item.id),
        );
        if (result.queued) {
          toast(result.message, "info");
        } else {
          setDetail(normalizeDetail(result.data));
        }
      } catch (e) {
        setDetail(previous);
        toast(
          e instanceof Error
            ? e.message
            : t("userPlaylist.orderFailed"),
          "error",
        );
      } finally {
        setReordering(false);
      }
    },
    [detail, reordering, removingId, toast],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-body-medium text-on-surface-variant">
        <Spinner /> {t("playlistDetail.loading")}
      </div>
    );
  }

  if (error || !detail) {
    const offline = Boolean(error) && isOffline();
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:px-8">
        <Link
          to="/playlists"
          className="mb-4 inline-flex items-center gap-1.5 text-label-large text-primary hover:text-primary/80"
        >
          <Icon
            name="arrow_back"
            className="text-[20px] rtl:-scale-x-100"
          />{" "}
          {t("nav.playlists")}
        </Link>
        <EmptyState
          icon={offline ? "cloud_off" : "playlist_remove"}
          title={
            offline
              ? t("playlistDetail.offlineTitle")
              : t("playlistDetail.notFoundTitle")
          }
          description={
            offline
              ? t("playlistDetail.offlineBody")
              : error ?? t("playlistDetail.notFoundBody")
          }
          action={
            <Button
              variant="outlined"
              onClick={() => {
                setLoading(true);
                void refresh();
              }}
            >
              <Icon name="refresh" className="text-[18px]" />
              {t("common.retry")}
            </Button>
          }
        />
      </div>
    );
  }

  const items = Array.isArray(detail.items) ? detail.items : [];
  // Older payloads have no flag; treat those playlists as the caller's own.
  const isOwner = detail.is_owner ?? true;
  const ownerLabel = detail.owner_email || t("playlists.otherUser");

  function playAll() {
    if (items.length === 0) return;
    playTrack(items[0], items);
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <Link
        to="/playlists"
        className="inline-flex w-fit items-center gap-1.5 rounded-full pe-3 text-label-large text-primary hover:text-primary/80"
      >
        <Icon
          name="arrow_back"
          className="text-[20px] rtl:-scale-x-100"
        />{" "}
        {t("nav.playlists")}
      </Link>

      <Card variant="outlined" className="p-4 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row">
          <PlaylistCollage
            tracks={items}
            coverUrl={detail.cover_url}
            className="aspect-square w-full sm:w-48"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h1 className="break-words text-headline-small text-on-surface">
                  {detail.name}
                </h1>
                <p className="mt-1 text-body-medium text-on-surface-variant">
                  {items.length}{" "}
                  {t(
                    items.length === 1
                      ? "library.songOne"
                      : "library.songMany",
                  )}
                </p>
                {!isOwner ? (
                  <p className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-secondary-container px-3 py-1 text-label-medium text-on-secondary-container">
                    <Icon name="share" className="shrink-0 text-[16px]" />
                    <span className="truncate">
                      {t("playlists.sharedBy", { owner: ownerLabel })}
                    </span>
                  </p>
                ) : null}
                {detail.description ? (
                  <p className="mt-1 max-w-prose whitespace-pre-line text-body-medium text-on-surface-variant">
                    {detail.description}
                  </p>
                ) : null}
              </div>
              {/* A member edits content and attributes; only the owner manages
                  sharing and can delete the playlist for everybody. */}
              <Menu
                label={t("userPlaylist.options")}
                actions={[
                  ...(isOwner
                    ? [
                        {
                          id: "share",
                          label: t("share.share"),
                          icon: "share",
                          onSelect: () => setShareOpen(true),
                        },
                      ]
                    : []),
                  {
                    id: "edit",
                    label: t("common.editDetails"),
                    icon: "edit",
                    onSelect: () => setEditOpen(true),
                  },
                  {
                    id: "delete",
                    label: isOwner
                      ? t("userPlaylist.delete")
                      : t("userPlaylist.removeFromMine"),
                    icon: "delete",
                    onSelect: () => setDeleteOpen(true),
                  },
                ]}
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <Button onClick={playAll} disabled={items.length === 0}>
                <Icon name="play_arrow" className="text-[18px]" />
                {t("common.play")}
              </Button>
              <Button
                variant="outlined"
                onClick={() => navigate(`/playlists/${detail.id}/add`)}
              >
                <Icon name="playlist_add" className="text-[18px]" />
                {t("nav.addTracks")}
              </Button>
              <OfflineAllButton items={offlineItems} />
            </div>
          </div>
        </div>
      </Card>

      {items.length > 0 ? (
        <Card variant="outlined" className="overflow-hidden">
          <ul className="divide-y divide-outline-variant">
            {items.map((track, index) => (
              <PlaylistTrackRow
                key={track.id}
                track={track}
                index={index}
                queue={items}
                reordering={reordering}
                removing={removingId === track.id}
                readOnly={false}
                onMoveUp={() => void move(index, -1)}
                onMoveDown={() => void move(index, 1)}
                onRemove={() => void removeTrack(track)}
                onEdit={() => setEditingTrack(track)}
              />
            ))}
          </ul>
        </Card>
      ) : (
        <EmptyState
          icon="queue_music"
          title={t("userPlaylist.emptyTitle")}
          description={
            isOwner
              ? t("userPlaylist.emptyOwnerBody")
              : t("userPlaylist.emptyOtherBody")
          }
          action={
            <Button
              variant="outlined"
              onClick={() => navigate(`/playlists/${detail.id}/add`)}
            >
              <Icon name="playlist_add" className="text-[18px]" />
              {t("nav.addTracks")}
            </Button>
          }
        />
      )}

      {isOwner ? (
        <PlaylistDialog
          open={editOpen}
          playlist={detail}
          onClose={() => setEditOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}

      {isOwner ? (
        <SharePlaylistDialog
          open={shareOpen}
          playlist={detail}
          onClose={() => setShareOpen(false)}
        />
      ) : null}

      {isOwner ? (
        <TrackEditDialog
          open={editingTrack !== null}
          track={editingTrack}
          onClose={() => setEditingTrack(null)}
          onSaved={handleTrackSaved}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        title={
          isOwner
            ? t("playlistDetail.confirmDeleteTitle")
            : t("userPlaylist.confirmRemoveTitle")
        }
        message={
          <>
            {t("playlistDetail.confirmDeletePrefix")}
            <span className="font-medium text-on-surface">{detail.name}</span>.
            {isOwner
              ? ` ${t("userPlaylist.confirmDeleteSuffix")}`
              : ` ${t("userPlaylist.confirmRemoveBody")}`}
          </>
        }
        confirmLabel={
          deleting ? t("userPlaylist.deleting") : t("common.delete")
        }
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          if (!deleting) setDeleteOpen(false);
        }}
      />
    </div>
  );
}

function PlaylistTrackRow({
  track,
  index,

  queue,
  reordering,
  removing,
  readOnly,
  onMoveUp,
  onMoveDown,
  onRemove,
  onEdit,
}: {
  track: Track;
  index: number;

  /** Tracks in playlist order, used as the player queue. */
  queue: Track[];
  reordering: boolean;
  removing: boolean;
  /** Shared playlists are read-only: no reorder, remove or edit controls. */
  readOnly: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onEdit: () => void;
}) {
  const { current, playTrack, togglePlay } = usePlayer();
  const playerActive = current?.id === track.id;

  // A custom cover is already signed; otherwise use the track's signed
  // thumbnail and only mint a token when neither is present.
  const { token } = useMediaToken(
    track.cover_url || track.thumbnail_url || !track.thumbnail_path
      ? null
      : track.asset_id,
  );
  const src =
    track.cover_url ?? track.thumbnail_url ?? token?.thumbnail_url ?? null;
  const credit = trackCredit(track);
  const mediaType = mediaTypeFor(track);
  const isImage = mediaType === "image";
  const toast = useToast();
  const { t } = useI18n();
  const offlineAction = useOfflineMenuAction(
    track.asset_id,
    track.title,
    mediaType === "video" ? "video" : "audio",
  );
  const [downloading, setDownloading] = useState(false);

  async function handleDownload() {
    if (downloading || !track.asset_id) return;
    setDownloading(true);
    try {
      const fresh = await getMediaToken(track.asset_id);
      if (!fresh?.url) {
        toast(t("transfers.prepareFailed"), "error");
        return;
      }
      startDeviceTransfer({
        assetId: track.asset_id,
        title: track.title,
        extension: extensionOf(track),
        kind: mediaType,
      });
    } catch (e) {
      toast(
        e instanceof Error
          ? e.message
          : t("transfers.prepareFailed"),
        "error",
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <li
      role="button"
      tabIndex={0}
      onClick={() => (playerActive ? togglePlay() : playTrack(track, queue))}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (playerActive) togglePlay();
        else playTrack(track, queue);
      }}
      className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-on-surface/8 focus-visible:-outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    >
      <span className="w-5 shrink-0 text-end text-label-medium tabular-nums text-on-surface-variant">
        {index + 1}
      </span>
      <Thumbnail src={src} icon={trackIcon(track)} className="h-11 w-11 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-title-small text-on-surface">
          {track.title}
        </p>
        <p className="truncate text-body-small text-on-surface-variant">
          {credit ||
            (track.duration_seconds
              ? formatDuration(track.duration_seconds)
              : "")}
        </p>
      </div>
      <div
        className="flex shrink-0 items-center gap-1.5"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {playerActive ? <NowPlayingIndicator /> : null}
          <Menu
            disabled={reordering || removing}
            label={t("common.moreActions")}
            actions={[
              ...(offlineAction ? [offlineAction] : []),
              ...(!isImage
                ? [
                    {
                      id: "download",
                      label: t("common.downloadFile"),
                      icon: "download",
                      onSelect: () => void handleDownload(),
                    },
                  ]
                : []),
              ...(!readOnly
                ? [
                    {
                      id: "move-up",
                      label: t("userPlaylist.moveUp"),
                      icon: "arrow_upward",
                      onSelect: onMoveUp,
                    },
                    {
                      id: "move-down",
                      label: t("userPlaylist.moveDown"),
                      icon: "arrow_downward",
                      onSelect: onMoveDown,
                    },
                    {
                      id: "edit",
                      label: t("common.editDetails"),
                      icon: "edit",
                      onSelect: onEdit,
                    },
                    {
                      id: "remove",
                      label: t("userPlaylist.removeFromPlaylist"),
                      icon: "playlist_remove",
                      danger: true,
                      onSelect: onRemove,
                    },
                  ]
                : []),
            ]}
          />
      </div>
      <TransferProgressInline assetId={track.asset_id} />
    </li>
  );
}
