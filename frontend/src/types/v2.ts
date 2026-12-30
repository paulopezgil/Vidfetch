/** Compact format capabilities returned by `POST /api/info`. */
export interface MediaFormats {
  heights: number[];
  has_720p: boolean;
  has_audio: boolean;
}

/** A flat playlist entry returned by `POST /api/info`. */
export interface InfoEntry {
  id?: string;
  title?: string;
  url?: string;
  duration?: number | null;
  thumbnail?: string | null;
}

/** Normalised metadata for a video or playlist (`POST /api/info`). */
export interface MediaInfo {
  type: "video" | "playlist";
  id?: string;
  canonical_id?: string;
  extractor_key?: string;
  title: string;
  channel?: string;
  duration?: number | null;
  thumbnail?: string | null;
  formats?: MediaFormats;
  video_count?: number;
  item_count?: number;
  truncated?: boolean;
  entries?: InfoEntry[];
  ext?: string;
  webpage_url?: string;
}

/** Lifecycle of a v2 download job. */
export type DownloadJobStatus =
  | "queued"
  | "resolving"
  | "downloading"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled";

/** Playlist jobs spawn per-video `playlist_item` jobs. */
export type DownloadJobKind = "video" | "playlist" | "playlist_item";

/** A per-user download job / history entry (`DownloadJobOut`). */
export interface DownloadJob {
  id: string;
  user_id: string;
  asset_id: string | null;
  playlist_id: string | null;
  kind: DownloadJobKind;
  source_url: string;
  title: string;
  options_hash: string;
  format_selector: string;
  status: DownloadJobStatus;
  progress: number;
  downloaded_bytes: number;
  total_bytes: number;
  speed: number;
  eta_seconds: number | null;
  error: string;
  attempts: number;
  cancel_requested: boolean;
  item_index: number;
  item_count: number;
  current_item_title: string;
  current_item_progress: number;
  /** Ready items of a `playlist` job; 0 for every other job kind. */
  ready_item_count: number;
  /** Items a `playlist` job left failed; 0 for every other job kind. */
  failed_item_count: number;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  completed_at: string | null;
}

/** Paginated response for `GET /api/downloads`. */
export interface DownloadJobList {
  items: DownloadJob[];
  total: number;
  limit: number;
  offset: number;
}

/** One YouTube search result, as returned by `GET /api/search`. */
export interface SearchResult {
  video_id: string;
  canonical_id: string;
  title: string;
  channel: string | null;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  webpage_url: string;
}

export interface SearchResultList {
  query: string;
  items: SearchResult[];
}

export type DownloadFormat =
  | "min"
  | "normal"
  | "max"
  | "best"
  | "2160p"
  | "1440p"
  | "1080p"
  | "720p"
  | "540p"
  | "480p"
  | "360p"
  | "240p"
  | "144p"
  | "audio"
  | "mp3";

/** Request body for `POST /api/downloads`. */
export interface CreateDownloadPayload {
  url: string;
  kind?: "video" | "playlist";
  format?: DownloadFormat;
  embed_subs?: boolean;
  playlist_id?: string;
  idempotency_key?: string;
}

/** Lifecycle of a playlist row (`playlists.status`). */
export type PlaylistStatus =
  | "pending"
  | "downloading"
  | "ready"
  | "partial"
  | "failed"
  | "cancelled";

/** Lifecycle of one item inside a playlist (`playlist_items.status`). */
export type PlaylistItemStatus =
  | "pending"
  | "downloading"
  | "ready"
  | "failed"
  | "cancelled";

/** One ready track owned by the caller (`GET /api/tracks`). */
export interface Track {
  id: string;
  asset_id: string;
  /**
   * Backing download job. Null for a curated-playlist item the viewer never
   * downloaded: those are asset-backed and playable without a job of theirs.
   */
  job_id: string | null;
  canonical_id: string;
  title: string;
  artist: string;
  album: string;
  cover_path: string | null;
  /** Short-lived signed URL for the uploaded cover, when one exists. */
  cover_url: string | null;
  thumbnail_path: string | null;
  /** Signed URL for the asset thumbnail, when the API can mint one. */
  thumbnail_url?: string | null;
  duration_seconds: number | null;
  file_size_bytes: number | null;
  output_ext: string | null;
  format_selector: string;
  /** Set when the asset was produced by a playlist item job. */
  playlist_id: string | null;
  status: DownloadJobStatus;
  downloaded_at: string;
  updated_at: string;
}

/** Paginated response for `GET /api/tracks`. */
export interface TrackList {
  items: Track[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * Editable track metadata (`PATCH /api/tracks/{track_id}`).
 *
 * Every field is the user's override; an empty string clears it so the
 * original job/asset metadata shows through again.
 */
export interface TrackUpdate {
  custom_title?: string;
  custom_artist?: string;
  custom_album?: string;
}

/** One autocomplete suggestion for an artist or album facet. */
export interface FacetItem {
  name: string;
  track_count: number;
}

/** Response for `GET /api/tracks/artists` and `GET /api/tracks/albums`. */
export interface FacetList {
  items: FacetItem[];
}

/** A playlist owned by the caller (`GET /api/playlists`). */
export interface PlaylistV2 {
  id: string;
  user_id: string;
  canonical_id: string;
  source_url: string;
  title: string;
  channel: string;
  thumbnail_path: string | null;
  /** Optional signed cover URL when the API can mint one for playlists. */
  thumbnail_url?: string | null;
  item_count: number;
  options_hash: string;
  format_selector: string;
  status: PlaylistStatus;
  created_at: string;
  updated_at: string;
}

/** A single video position inside a playlist. */
export interface PlaylistItemV2 {
  id: string;
  playlist_id: string;
  position: number;
  canonical_id: string;
  source_url: string;
  title: string;
  /** Channel of this individual video, when the source reports one. */
  channel?: string;
  duration_seconds: number | null;
  asset_id: string | null;
  job_id: string | null;
  status: PlaylistItemStatus;
  error: string;
  /** Optional signed thumbnail URL when the API can mint one for items. */
  thumbnail_url?: string | null;
  created_at: string;
  updated_at: string;
}

/** `GET /api/playlists/{playlist_id}` — playlist plus its ordered items. */
export interface PlaylistDetailV2 extends PlaylistV2 {
  items: PlaylistItemV2[];
}

/** Paginated response for `GET /api/playlists`. */
export interface PlaylistList {
  items: PlaylistV2[];
  total: number;
  limit: number;
  offset: number;
}

/**
 * A curated playlist owned by the caller (`GET /api/user-playlists`).
 *
 * Unlike `PlaylistV2`, which mirrors a downloaded source playlist, a curated
 * playlist holds an explicit, user-ordered selection of the caller's tracks.
 */
export interface UserPlaylist {
  id: string;
  user_id: string;
  name: string;
  description: string;
  /** Relative cover path, when a custom cover exists. */
  cover_path: string | null;
  /** Signed URL for `cover_path`, when the API could sign one. */
  cover_url?: string | null;
  track_count: number;
  /** Owner's email; set on shared listings and the owner's own entry. */
  owner_email?: string;
  /** Whether the caller owns this playlist. Absent on older payloads. */
  is_owner?: boolean;
  created_at: string;
  updated_at: string;
}

/** One user a curated playlist is shared with (`UserPlaylistShareOut`). */
export interface UserPlaylistShare {
  user_id: string;
  email: string;
  created_at: string;
}

/** `GET /api/user-playlists/{playlist_id}/shares` — current recipients. */
export interface UserPlaylistShareList {
  items: UserPlaylistShare[];
}

/** Request body for `POST /api/user-playlists/{playlist_id}/shares`. */
export interface UserPlaylistShareInput {
  /** Email of the recipient account. */
  email: string;
}

/** `GET /api/user-playlists/{playlist_id}` — playlist plus ordered tracks. */
export interface UserPlaylistDetail extends UserPlaylist {
  items: Track[];
}

/** Paginated response for `GET /api/user-playlists`. */
export interface UserPlaylistList {
  items: UserPlaylist[];
  total: number;
  limit: number;
  offset: number;
}

/** Request body for creating or renaming a curated playlist. */
export interface UserPlaylistInput {
  /** Trimmed name, 1–200 characters. */
  name: string;
  /** Optional description, up to 500 characters. */
  description?: string;
}

/**
 * Short-lived signed media URL (`POST /api/media/{asset_id}/token`).
 *
 * `url` streams the asset; `thumbnail_url` is `null` when the asset has no
 * thumbnail. Refresh before `expires_at` (or `expires_in` seconds) elapse.
 */
export interface MediaToken {
  token: string;
  url: string;
  thumbnail_url: string | null;
  expires_at: string;
  expires_in: number;
  /** Stored file size, used to slice the transfer; absent on older servers. */
  size_bytes?: number | null;
  /** Download name suggested by the server; absent on older servers. */
  filename?: string | null;
}

const ACTIVE_STATUSES: ReadonlySet<DownloadJobStatus> = new Set([
  "queued",
  "resolving",
  "downloading",
  "processing",
]);

/** Whether a job is still in flight (non-terminal). */
export function isActiveJob(status: DownloadJobStatus): boolean {
  return ACTIVE_STATUSES.has(status);
}
