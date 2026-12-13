import type { DownloadFormat } from "../types/v2";
import { translate } from "../i18n";

/**
 * Video quality levels offered by the menu, lowest first.
 *
 * The backend resolves each level to a height cap with a downward fallback and
 * retries with `best`, so the three levels are always selectable regardless of
 * the heights a source reports.
 */
export const VIDEO_FORMATS = ["min", "normal", "max"] as const;

/** Legacy per-height profiles that stored jobs may still carry. */
const LEGACY_HEIGHT_FORMATS = [
  "2160p",
  "1440p",
  "1080p",
  "720p",
  "540p",
  "480p",
  "360p",
  "240p",
  "144p",
] as const;

/** Height cap a legacy profile was chosen for; higher caps mean more quality. */
const HEIGHT_LEVELS: Record<number, DownloadFormat> = {
  2160: "max",
  1440: "max",
  1080: "max",
  720: "normal",
  540: "normal",
  480: "min",
  360: "min",
  240: "min",
  144: "min",
};

const DOWNLOAD_FORMATS = new Set<DownloadFormat>([
  ...VIDEO_FORMATS,
  "best",
  ...LEGACY_HEIGHT_FORMATS,
  "audio",
  "mp3",
]);

/** Map an exact height to the level that covers it. */
function levelForHeight(height: number): DownloadFormat | null {
  return HEIGHT_LEVELS[height] ?? null;
}

/** True for the profiles that only produce audio. */
export function isAudioFormat(format: DownloadFormat): boolean {
  return format === "audio" || format === "mp3";
}

/** Metadata an info preview needs to tell an audio-only source apart. */
export interface SourceFormatHint {
  type: "video" | "playlist";
  formats?: { heights?: number[]; has_audio?: boolean };
}

/**
 * A single media item that reports audio but no video heights is audio-only.
 * Playlists are never audio-only: their entries are downloaded individually.
 */
export function isAudioOnlySource(info: SourceFormatHint): boolean {
  return (
    info.type !== "playlist" &&
    (info.formats?.heights?.length ?? 0) === 0 &&
    info.formats?.has_audio === true
  );
}

/**
 * Profile a preview submits. An audio-only source can only produce music, so
 * it always uses the MP3 profile even if the state held a stale video level.
 */
export function resolveFormat(
  audioOnly: boolean,
  selected: DownloadFormat,
): DownloadFormat {
  return audioOnly ? "mp3" : selected;
}

/**
 * Profile a fresh preview starts on: music. Most downloads are songs, and the
 * video levels stay one click away in the menu.
 */
export const DEFAULT_FORMAT: DownloadFormat = "mp3";

/** The profile a preview opens on, honouring the audio-only rule. */
export function defaultFormat(audioOnly: boolean): DownloadFormat {
  return resolveFormat(audioOnly, DEFAULT_FORMAT);
}

/** True when a value is one of the profiles the backend accepts. */
export function isDownloadFormat(value: string): value is DownloadFormat {
  return DOWNLOAD_FORMATS.has(value as DownloadFormat);
}

/**
 * Read the profile from a stored selector.
 *
 * Jobs and playlists store the intent (`normal`, `audio`, optionally `+subs`).
 * Rows written by older versions can still hold a per-height profile (`720p`)
 * or a raw yt-dlp selector, so those are recognised and folded into the level
 * that covers them. Unknown values fall back to `max`, which always resolves.
 */
export function formatFromSelector(selector: string): DownloadFormat {
  const value = (selector ?? "").trim().toLowerCase();
  const intent = value.split("+")[0];

  if (intent === "min" || intent === "normal" || intent === "max") {
    return intent;
  }
  // `audio` was the old "best native audio" profile; music now has a single
  // MP3 profile, so stored selectors read as it.
  if (intent === "audio") return "mp3";
  if (intent === "mp3") return intent;
  if (intent === "best") return "max";

  // Legacy stored heights (`720p`) and raw height caps (`height<=720`).
  const heightMatch =
    value.match(/height\s*<=\s*(\d+)/) ?? value.match(/(\d{3,4})p\b/);
  if (heightMatch) {
    const level = levelForHeight(Number(heightMatch[1]));
    if (level) return level;
  }

  // Raw `bestvideo+bestaudio/best` is the full-quality profile; a bare
  // `bestaudio` selector was the old MP3 path.
  if (value.includes("bestvideo")) return "max";
  if (value.includes("bestaudio") || value.includes("mp3")) return "mp3";
  return "max";
}

/** Human label for a stored selector, used by jobs and library rows. */
export function formatLabel(selector: string): string {
  const format = formatFromSelector(selector);
  // Everything audio-only (including the legacy `audio` selector) is the
  // single music profile the UI offers.
  if (format === "mp3" || format === "audio") return translate("format.music");
  if (format === "min") return translate("format.min");
  if (format === "normal") return translate("format.normal");
  return translate("format.max");
}
