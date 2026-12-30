import type { DownloadJob } from "../types/v2";
import { formatFromSelector, isAudioFormat } from "./formats";

/** Noun the download cards use for the items of a job. */
export type JobItemNoun = "song" | "video";

/**
 * True when a job was downloaded with an audio profile (`mp3`, or a legacy
 * `audio`/`bestaudio` selector).
 *
 * The music profile produces songs, so labelling such a job's items "video 3
 * of 12" misnames what the user gets. Video-quality jobs keep the video copy.
 */
export function isAudioJob(job: Pick<DownloadJob, "format_selector">): boolean {
  return isAudioFormat(formatFromSelector(job.format_selector));
}

/** Which noun the job's items deserve: songs for audio, videos otherwise. */
export function jobItemNoun(
  job: Pick<DownloadJob, "format_selector">,
): JobItemNoun {
  return isAudioJob(job) ? "song" : "video";
}

/** Show finished jobs for this long after they reach a terminal state. */
export const RECENT_WINDOW_MS = 10 * 60 * 1000;

/** Most recently finished jobs the Downloads tab lists. */
const RECENT_LIMIT = 3;

/** The two lists the Downloads tab renders below the active downloads. */
export interface DownloadListSections {
  /** Every download that failed or was cancelled, however old. */
  unsuccessful: DownloadJob[];
  /** The newest ready downloads of the last few minutes. */
  recent: DownloadJob[];
}

function finishedStamp(job: DownloadJob): number {
  return Date.parse(job.completed_at ?? job.updated_at);
}

function isRecentJob(job: DownloadJob, now: number): boolean {
  const time = finishedStamp(job);
  return Number.isFinite(time) && now - time < RECENT_WINDOW_MS;
}

/**
 * Split the finished jobs into the sections the Downloads tab shows.
 *
 * Per-song child jobs (`kind === "playlist_item"`) are dropped: a playlist
 * download is one `playlist` job whose row already carries the state, the
 * progress and the error, so its 40 songs would otherwise appear as 40 extra
 * failed or finished downloads. The filtering lives here, not in
 * `DownloadsProvider`, because `Library` and `PlaylistDetail` need the full
 * list.
 *
 * `recent` is ordered by the finished stamp, newest first: the API lists jobs
 * by `created_at`, so a long download that finished last arrives first and the
 * slice would otherwise keep the wrong three.
 */
export function downloadListSections(
  finishedJobs: readonly DownloadJob[],
  now: number = Date.now(),
): DownloadListSections {
  const listed = finishedJobs.filter((job) => job.kind !== "playlist_item");

  return {
    // Cancelled jobs belong here as well: they are just as unfinished as a
    // failure, and this section is the only place that can retry or delete
    // them.
    unsuccessful: listed.filter((job) => isRetryableJob(job)),
    recent: listed
      .filter((job) => job.status === "ready" && isRecentJob(job, now))
      .sort((a, b) => finishedStamp(b) - finishedStamp(a))
      .slice(0, RECENT_LIMIT),
  };
}

/** How far a playlist download got, in the terms the Downloads tab shows. */
export type PlaylistTallyState = "complete" | "partial" | "pending";

export interface PlaylistTally {
  total: number;
  ready: number;
  failed: number;
  state: PlaylistTallyState;
}

/**
 * The item tally of a `playlist` job.
 *
 * `ready_item_count` and `failed_item_count` come from the API; a job whose
 * backend predates them reports 0/0, which reads as "pending" here rather than
 * claiming the playlist is complete.
 */
export function playlistTally(
  job: Pick<
    DownloadJob,
    "item_count" | "ready_item_count" | "failed_item_count"
  >,
): PlaylistTally {
  const total = Math.max(0, job.item_count || 0);
  const ready = Math.min(Math.max(0, job.ready_item_count || 0), total);
  const failed = Math.min(
    Math.max(0, job.failed_item_count || 0),
    total - ready,
  );
  // Anything that is not "every item ready" is amber, including a playlist
  // where every item failed: a grey "0/12" next to a red FAILED chip would say
  // two different things about the same run.
  const state: PlaylistTallyState =
    total > 0 && ready >= total
      ? "complete"
      : ready > 0 || failed > 0
        ? "partial"
        : "pending";
  return { total, ready, failed, state };
}

/** Whether a finished job can be re-queued from the Downloads tab. */
export function isRetryableJob(job: Pick<DownloadJob, "status">): boolean {
  return job.status === "failed" || job.status === "cancelled";
}
