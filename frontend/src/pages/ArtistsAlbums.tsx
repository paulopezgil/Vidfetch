import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Track } from "../types/v2";
import { formatDuration } from "../lib";
import { useI18n } from "../i18n";
import { getMediaToken, listTracks } from "../lib/api";
import Card from "../components/Card";
import EmptyState from "../components/EmptyState";
import ErrorBanner from "../components/ErrorBanner";
import GroupEditDialog, {
  type GroupEditKind,
} from "../components/GroupEditDialog";
import Icon from "../components/Icon";
import IconButton from "../components/IconButton";
import Menu from "../components/Menu";
import OfflineAllButton from "../components/OfflineAllButton";
import NowPlayingIndicator from "../components/NowPlayingIndicator";
import SegmentedButton from "../components/SegmentedButton";
import Spinner from "../components/Spinner";
import Thumbnail from "../components/Thumbnail";
import TrackEditDialog from "../components/TrackEditDialog";
import { useToast } from "../components/Toast";
import { usePlayer } from "../player/PlayerProvider";
import { useMediaToken } from "../lib/useMediaToken";
import { extensionOf, mediaTypeFor } from "../lib/trackDisplay";
import { startDeviceTransfer } from "../downloads/transfers";
import TransferProgressInline from "../components/TransferProgressInline";
import { useImageCache } from "../offline/images";
import { useOfflineMenuAction } from "../components/useOfflineMenuAction";
import type { OfflineBatchItem } from "../offline/batch";

type GroupTab = "artists" | "albums";

interface Group {
  name: string;
  tracks: Track[];
}

const TRACK_LIMIT = 200;

const tabOptions = [
  { value: "artists", labelKey: "library.artists", icon: "person" },
  { value: "albums", labelKey: "library.albums", icon: "album" },
] as const;

// Stable sentinels for the fallback bucket: the displayed label is translated
// at render time, but grouping and drill-down selection stay locale-neutral.
const UNKNOWN_ARTIST = "__unknown_artist__";
const UNKNOWN_ALBUM = "__unknown_album__";

function groupLabel(
  name: string,
  t: (key: "artists.unknownArtist" | "artists.unknownAlbum") => string,
): string {
  if (name === UNKNOWN_ARTIST) return t("artists.unknownArtist");
  if (name === UNKNOWN_ALBUM) return t("artists.unknownAlbum");
  return name;
}

/**
 * Group tracks by a trimmed metadata field, folding blank values into the
 * supplied fallback and keeping the fallback bucket last.
 */
function groupTracks(
  tracks: Track[],
  pick: (track: Track) => string,
  fallback: string,
): Group[] {
  const buckets = new Map<string, Track[]>();
  for (const track of tracks) {
    const name = pick(track).trim() || fallback;
    const bucket = buckets.get(name);
    if (bucket) bucket.push(track);
    else buckets.set(name, [track]);
  }

  return [...buckets.entries()]
    .map(([name, groupItems]) => ({ name, tracks: groupItems }))
    .sort((a, b) => {
      if (a.name === fallback) return 1;
      if (b.name === fallback) return -1;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });
}

/** Artists and albums derived from the caller's tracks, with drill-down. */
export default function ArtistsAlbums({
  initialTab = "artists",
  embedded = false,
}: {
  /** Section requested by the route, also used to resync on navigation. */
  initialTab?: GroupTab;
  /** Renders inside the Biblioteca hub, which owns the section switch. */
  embedded?: boolean;
}) {
  const { t } = useI18n();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [tab, setTab] = useState<GroupTab>(initialTab);
  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Track | null>(null);
  const [editingGroup, setEditingGroup] = useState<{
    kind: GroupEditKind;
    name: string;
    tracks: Track[];
  } | null>(null);
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const query = (searchParams.get("q") ?? "").trim();
  const normalizedQuery = query.toLocaleLowerCase("ca");

  // The hub owns the shared search; group only the tracks that match it.
  const filteredTracks = useMemo(() => {
    if (!normalizedQuery) return tracks;
    return tracks.filter((track) =>
      [track.title, track.artist, track.album].some((value) =>
        (value ?? "").toLocaleLowerCase("ca").includes(normalizedQuery),
      ),
    );
  }, [normalizedQuery, tracks]);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    try {
      const page = await listTracks({ limit: TRACK_LIMIT });
      setTracks(page.items);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : t("artists.loadFailed"),
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The hub switch navigates between `/library/albums` and
  // `/library/artists`; follow the new route and close any drill-down.
  useEffect(() => {
    setTab(initialTab);
    setSelected(null);
  }, [initialTab]);

  // A new query starts from the overview instead of a stale drill-down.
  useEffect(() => {
    setSelected(null);
  }, [normalizedQuery]);

  const artists = useMemo(
    () => groupTracks(filteredTracks, (track) => track.artist, UNKNOWN_ARTIST),
    [filteredTracks],
  );
  const albums = useMemo(
    () => groupTracks(filteredTracks, (track) => track.album, UNKNOWN_ALBUM),
    [filteredTracks],
  );

  const groups = tab === "artists" ? artists : albums;
  const selectedGroup = selected
    ? groups.find((group) => group.name === selected) ?? null
    : null;

  // Every track of the open album (or artist), including the ones the server
  // has not downloaded yet: those are why it can be only partly offline.
  const groupOfflineItems = useMemo<OfflineBatchItem[]>(() => {
    if (!selectedGroup) return [];
    return selectedGroup.tracks.map((track) => ({
      assetId: mediaTypeFor(track) === "image" ? null : track.asset_id,
      title: track.title,
      kind: mediaTypeFor(track) === "video" ? "video" : "audio",
    }));
  }, [selectedGroup]);

  const changeTab = useCallback((value: string) => {
    setTab(value === "albums" ? "albums" : "artists");
    setSelected(null);
  }, []);

  const handleSaved = useCallback(
    (updated: Track) => {
      // Replacing the track in place regroups the artist/album buckets, and
      // the selected drill-down reflects the new metadata immediately.
      setTracks((prev) =>
        prev.map((track) => (track.id === updated.id ? updated : track)),
      );
      toast(t("library.trackUpdated"), "success");
    },
    [t, toast],
  );

  const handleGroupApplied = useCallback(
    (failed: number) => {
      // Refetch so the regroup reflects every saved row, not just optimistic
      // copies; a partial failure still refreshes what did save. The refresh
      // is silent so the dialog never unmounts mid-retry.
      void refresh({ silent: true });
      if (failed === 0) toast(t("artists.applied"), "success");
    },
    [refresh, t, toast],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-3 py-20 text-body-medium text-on-surface-variant">
        <Spinner /> {t("artists.loading")}
      </div>
    );
  }

  const containerClass = embedded
    ? "w-full space-y-6"
    : "mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8";

  return (
    <div className={containerClass}>
      {error ? <ErrorBanner message={error} onRetry={refresh} /> : null}

      {!error && tracks.length === 0 ? (
        <EmptyState
          icon="library_music"
          title={t("artists.emptyTitle")}
          description={t("artists.emptyBody")}
        />
      ) : null}

      {!error && tracks.length > 0 && filteredTracks.length === 0 ? (
        <EmptyState
          icon="search_off"
          title={t("library.searchEmptyTitle")}
          description={t("library.searchEmptyBody", {
            item: t("library.songOne"),
            query,
          })}
        />
      ) : null}

      {tracks.length > 0 && filteredTracks.length > 0 ? (
        <>
          {!embedded ? (
            <div className="px-1">
              <SegmentedButton
                options={tabOptions.map((option) => ({
                  value: option.value,
                  label: t(option.labelKey),
                  icon: option.icon,
                }))}
                value={tab}
                onChange={changeTab}
                label={t("artists.groupBy")}
              />
            </div>
          ) : null}

          {selectedGroup ? (
            <section
              aria-labelledby="group-heading"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <IconButton
                  label={
                    tab === "artists"
                      ? t("artists.backToArtists")
                      : t("artists.backToAlbums")
                  }
                  onClick={() => setSelected(null)}
                >
                  <Icon
                    name="arrow_back"
                    className="text-[20px] rtl:-scale-x-100"
                  />
                </IconButton>
                <div className="min-w-0 flex-1">
                  <h2
                    id="group-heading"
                    className="truncate text-title-large text-on-surface"
                  >
                    {groupLabel(selectedGroup.name, t)}
                  </h2>
                  <p className="text-body-small text-on-surface-variant">
                    {selectedGroup.tracks.length}{" "}
                    {t(
                      selectedGroup.tracks.length === 1
                        ? "library.songOne"
                        : "library.songMany",
                    )}
                  </p>
                </div>
                <OfflineAllButton items={groupOfflineItems} />
                <Menu
                  label={t("common.moreActions")}
                  actions={[
                    {
                      id: "edit-group",
                      label:
                        tab === "albums"
                          ? t("artists.editAlbum")
                          : t("artists.editGroup"),
                      icon: "edit",
                      onSelect: () =>
                        setEditingGroup({
                          kind: tab === "albums" ? "album" : "artist",
                          // The fallback bucket has no real name to prefill.
                          name:
                            selectedGroup.name === UNKNOWN_ARTIST ||
                            selectedGroup.name === UNKNOWN_ALBUM
                              ? ""
                              : selectedGroup.name,
                          tracks: selectedGroup.tracks,
                        }),
                    },
                  ]}
                />
              </div>

              <Card
                variant="outlined"
                className="divide-y divide-outline-variant overflow-hidden"
              >
                {selectedGroup.tracks.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    queue={selectedGroup.tracks}
                    onEdit={() => setEditing(track)}
                  />
                ))}
              </Card>
            </section>
          ) : (
            <section aria-labelledby="group-grid-heading" className="space-y-3">
              <div className="flex items-baseline justify-between gap-3 px-1">
                <h2
                  id="group-grid-heading"
                  className="text-title-medium text-on-surface"
                >
                  {tab === "artists"
                    ? t("library.artists")
                    : t("library.albums")}
                </h2>
                <span className="text-label-medium text-on-surface-variant">
                  {groups.length}
                </span>
              </div>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {groups.map((group) => (
                  <li key={group.name} className="min-w-0">
                    <GroupCard
                      group={group}
                      variant={tab}
                      onSelect={() => setSelected(group.name)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : null}

      <TrackEditDialog
        open={editing !== null}
        track={editing}
        onClose={() => setEditing(null)}
        onSaved={handleSaved}
      />

      <GroupEditDialog
        open={editingGroup !== null}
        kind={editingGroup?.kind ?? "artist"}
        name={editingGroup?.name ?? ""}
        tracks={editingGroup?.tracks ?? []}
        onClose={() => setEditingGroup(null)}
        onApplied={handleGroupApplied}
      />
    </div>
  );
}

function GroupCard({
  group,
  variant,
  onSelect,
}: {
  group: Group;
  variant: GroupTab;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const count = group.tracks.length;

  return (
    <Card
      variant="elevated"
      className="h-full overflow-hidden rounded-lg transition-shadow duration-200 hover:shadow-elevation-2 focus-within:shadow-elevation-2"
    >
      <button
        type="button"
        onClick={onSelect}
        className="flex h-full w-full flex-col items-center gap-3 p-3 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
      >
        <GroupArtwork group={group} variant={variant} />
        <span className="min-w-0 self-stretch">
          <span className="block truncate text-title-small text-on-surface">
            {groupLabel(group.name, t)}
          </span>
          <span className="mt-0.5 block text-label-medium text-on-surface-variant">
            {count} {t(count === 1 ? "library.songOne" : "library.songMany")}
          </span>
        </span>
      </button>
    </Card>
  );
}

/**
 * Group artwork from the first track: a square album cover, or a vinyl-style
 * record for artists. Neither reads as a user profile avatar, and the fallback
 * icons are music glyphs (`album` / `graphic_eq`) rather than `person`.
 */
function GroupArtwork({
  group,
  variant,
}: {
  group: Group;
  variant: GroupTab;
}) {
  const first = group.tracks[0] ?? null;
  const { token } = useMediaToken(
    first && !first.cover_url && !first.thumbnail_url && first.thumbnail_path
      ? first.asset_id
      : null,
  );
  const artwork =
    first?.cover_url ?? first?.thumbnail_url ?? token?.thumbnail_url ?? null;

  if (variant === "albums") {
    return <AlbumArtwork src={artwork} />;
  }

  return <VinylArtwork src={artwork} />;
}

/** Rounded-square cover art, with an album glyph when nothing is available. */
function AlbumArtwork({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  useImageCache(src);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="block aspect-square w-full rounded-md object-cover"
      />
    );
  }

  return (
    <span className="flex aspect-square w-full items-center justify-center rounded-md bg-surface-container-high text-on-surface-variant">
      <Icon name="album" className="text-[40px]" />
    </span>
  );
}

/** Circular record with groove ring and center spindle. */
function VinylArtwork({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  useImageCache(src);

  return (
    <span
      aria-hidden="true"
      className="relative block aspect-square w-full"
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          className="block h-full w-full rounded-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant">
          <Icon name="graphic_eq" className="text-[40px]" />
        </span>
      )}
      {/* Vinyl grooves plus a center label and spindle hole. */}
      <span className="pointer-events-none absolute inset-[8%] rounded-full border border-on-surface/10" />
      <span className="pointer-events-none absolute start-1/2 top-1/2 h-[26%] w-[26%] -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2 rounded-full bg-primary-container/95 ring-1 ring-outline-variant" />
      <span className="pointer-events-none absolute start-1/2 top-1/2 h-[7%] w-[7%] -translate-x-1/2 -translate-y-1/2 rtl:translate-x-1/2 rounded-full bg-on-primary-container/60" />
    </span>
  );
}

function TrackRow({
  track,
  queue,
  onEdit,
}: {
  track: Track;
  queue: Track[];
  onEdit: () => void;
}) {
  const { current, playTrack, togglePlay } = usePlayer();
  const toast = useToast();
  const { t } = useI18n();
  // Only ask for a token when the track has neither signed artwork URL nor a
  // thumbnail path; the API now sends `thumbnail_url` for ready tracks.
  const { token } = useMediaToken(
    !track.cover_url && !track.thumbnail_url && track.thumbnail_path
      ? track.asset_id
      : null,
  );
  const [downloading, setDownloading] = useState(false);
  const artwork =
    track.cover_url ?? track.thumbnail_url ?? token?.thumbnail_url ?? null;
  const active = current?.id === track.id;
  const mediaType = mediaTypeFor(track);
  const isImage = mediaType === "image";
  const credit = [track.artist, track.album]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .join(" · ");
  const duration = formatDuration(track.duration_seconds);
  const offlineAction = useOfflineMenuAction(
    track.asset_id,
    track.title,
    mediaType === "video" ? "video" : "audio",
  );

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
    <div
      role="button"
      tabIndex={0}
      onClick={() => (active ? togglePlay() : playTrack(track, queue))}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (active) togglePlay();
        else playTrack(track, queue);
      }}
      className={`flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-on-surface/8 focus-visible:-outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${
        active ? "bg-surface-container" : ""
      }`}
    >
      <Thumbnail
        src={artwork}
        icon="music_note"
        className="h-11 w-11 shrink-0"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-title-small text-on-surface">
          {track.title}
        </p>
        <p className="truncate text-body-small text-on-surface-variant">
          {credit || t("artists.unknownArtist")}
          {duration ? ` · ${duration}` : ""}
        </p>
      </div>
      <div
        className="flex shrink-0 items-center gap-1.5"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        {active ? <NowPlayingIndicator /> : null}
        <Menu
          label={t("common.moreActions")}
          actions={[
            ...(!isImage && offlineAction ? [offlineAction] : []),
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
            {
              id: "edit",
              label: t("common.editDetails"),
              icon: "edit",
              onSelect: onEdit,
            },
          ]}
        />
      </div>
      <TransferProgressInline assetId={track.asset_id} />
    </div>
  );
}
