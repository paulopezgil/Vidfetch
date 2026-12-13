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
