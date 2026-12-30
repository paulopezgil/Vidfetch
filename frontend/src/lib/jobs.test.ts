import { describe, expect, it } from "vitest";
import type { DownloadJob } from "../types/v2";
import {
  downloadListSections,
  isAudioJob,
  isRetryableJob,
  jobItemNoun,
  playlistTally,
} from "./jobs";

function makeJob(overrides: Partial<DownloadJob> = {}): DownloadJob {
  return {
    id: "job-1",
    user_id: "user-1",
    asset_id: null,
    playlist_id: null,
    kind: "video",
    source_url: "https://example.test/watch?v=1",
    title: "Song",
    options_hash: "hash",
    format_selector: "mp3",
    status: "downloading",
    progress: 0,
    downloaded_bytes: 0,
    total_bytes: 0,
    speed: 0,
    eta_seconds: null,
    error: "",
    attempts: 0,
    cancel_requested: false,
    item_index: 0,
    item_count: 0,
    current_item_title: "",
    current_item_progress: 0,
    ready_item_count: 0,
    failed_item_count: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    started_at: null,
    completed_at: null,
    ...overrides,
  };
}

describe("isAudioJob", () => {
  it("reads the music profile from the stored selector", () => {
    expect(isAudioJob(makeJob({ format_selector: "mp3" }))).toBe(true);
  });

  it("reads the legacy native-audio selector as music", () => {
    // `audio` was the old "best native audio" intent; stored jobs still carry
    // it and it now means the single MP3 profile.
    expect(isAudioJob(makeJob({ format_selector: "audio" }))).toBe(true);
    expect(isAudioJob(makeJob({ format_selector: "bestaudio" }))).toBe(true);
  });

  it("keeps video jobs out of the music wording", () => {
    expect(isAudioJob(makeJob({ format_selector: "normal" }))).toBe(false);
    expect(isAudioJob(makeJob({ format_selector: "720p" }))).toBe(false);
    expect(isAudioJob(makeJob({ format_selector: "height<=720" }))).toBe(false);
    expect(isAudioJob(makeJob({ format_selector: "max" }))).toBe(false);
  });
});

describe("jobItemNoun", () => {
  it("calls an audio job's items songs", () => {
    expect(jobItemNoun(makeJob({ format_selector: "mp3" }))).toBe("song");
  });

  it("keeps calling a video job's items videos", () => {
    expect(jobItemNoun(makeJob({ format_selector: "normal" }))).toBe("video");
  });
});

const NOW = Date.parse("2026-01-01T12:00:00Z");

/** A finished job whose terminal stamp is `minutesAgo` before `NOW`. */
function finished(
  id: string,
  status: DownloadJob["status"],
  minutesAgo: number,
  overrides: Partial<DownloadJob> = {},
): DownloadJob {
  const stamp = new Date(NOW - minutesAgo * 60_000).toISOString();
  return makeJob({
    id,
    status,
    completed_at: stamp,
    updated_at: stamp,
    ...overrides,
  });
}

describe("downloadListSections", () => {
  it("never lists the per-song child jobs of a playlist download", () => {
    // A playlist download is one playlist job plus one `playlist_item` job per
    // song. The playlist row already carries the state and the progress, so the
    // songs must not appear as extra failed or finished downloads.
    const { unsuccessful, recent } = downloadListSections(
      [
        finished("playlist", "failed", 1),
        finished("song-1", "failed", 2, { kind: "playlist_item" }),
        finished("song-2", "failed", 3, { kind: "playlist_item" }),
        finished("ready-playlist", "ready", 4, { kind: "playlist" }),
        finished("song-3", "ready", 5, { kind: "playlist_item" }),
      ],
      NOW,
    );

    expect(unsuccessful.map((job) => job.id)).toEqual(["playlist"]);
    expect(recent.map((job) => job.id)).toEqual(["ready-playlist"]);
  });

  it("lists failed and cancelled downloads, and the recent ready ones", () => {
    const { unsuccessful, recent } = downloadListSections(
      [
        finished("ok-1", "ready", 1),
        finished("bad-1", "failed", 2),
        finished("gone-1", "cancelled", 3),
        finished("ok-2", "ready", 4),
      ],
      NOW,
    );

    expect(unsuccessful.map((job) => job.id)).toEqual(["bad-1", "gone-1"]);
    expect(recent.map((job) => job.id)).toEqual(["ok-1", "ok-2"]);
  });

  it("keeps only the last ten minutes of finished downloads", () => {
    const { recent } = downloadListSections(
      [
        finished("fresh", "ready", 1),
        finished("edge", "ready", 9),
        finished("stale", "ready", 11),
      ],
      NOW,
    );

    expect(recent.map((job) => job.id)).toEqual(["fresh", "edge"]);
  });

  it("falls back to updated_at when a job has no completed_at", () => {
    const { recent } = downloadListSections(
      [
        finished("stamped", "ready", 2, { completed_at: null }),
        {
          ...finished("unstamped", "ready", 0),
          completed_at: null,
          updated_at: new Date(NOW - 30 * 60_000).toISOString(),
        },
      ],
      NOW,
    );

    expect(recent.map((job) => job.id)).toEqual(["stamped"]);
  });

  it("lists at most three recently finished downloads", () => {
    const { recent } = downloadListSections(
      [
        finished("a", "ready", 5),
        finished("b", "ready", 1),
        finished("c", "ready", 4),
        finished("d", "ready", 2),
      ],
      NOW,
    );

    expect(recent.map((job) => job.id)).toEqual(["b", "d", "c"]);
  });

  it("orders the recent list by when each download finished", () => {
    // The API returns jobs by `created_at`, so an old job that finished last
    // arrives first. "Recently finished" must read by the finished stamp, not
    // by the order the API happened to use.
    const { recent } = downloadListSections(
      [
        finished("finished-first", "ready", 8),
        finished("finished-last", "ready", 1),
      ],
      NOW,
    );

    expect(recent.map((job) => job.id)).toEqual([
      "finished-last",
      "finished-first",
    ]);
  });
});

describe("playlistTally", () => {
  it("reports a complete playlist only when every item is ready", () => {
    expect(
      playlistTally({ item_count: 12, ready_item_count: 12, failed_item_count: 0 }),
    ).toEqual({ total: 12, ready: 12, failed: 0, state: "complete" });
  });

  it("reports a partial playlist while items are missing", () => {
    expect(
      playlistTally({ item_count: 12, ready_item_count: 7, failed_item_count: 1 }),
    ).toEqual({ total: 12, ready: 7, failed: 1, state: "partial" });
  });

  it("never claims more items than the playlist has", () => {
    // A stale or unknown backend could report a tally that overshoots.
    expect(
      playlistTally({ item_count: 3, ready_item_count: 9, failed_item_count: 9 }),
    ).toEqual({ total: 3, ready: 3, failed: 0, state: "complete" });
  });

  it("reports an all-failed playlist as partial, not pending", () => {
    // A grey "0/12" next to a red FAILED chip would contradict itself.
    expect(
      playlistTally({ item_count: 12, ready_item_count: 0, failed_item_count: 12 }),
    ).toEqual({ total: 12, ready: 0, failed: 12, state: "partial" });
  });

  it("stays pending when the backend does not report a tally", () => {
    expect(
      playlistTally({ item_count: 5, ready_item_count: 0, failed_item_count: 0 }),
    ).toEqual({ total: 5, ready: 0, failed: 0, state: "pending" });
  });
});

describe("isRetryableJob", () => {
  it("allows the jobs the API lets the user retry", () => {
    expect(isRetryableJob({ status: "failed" })).toBe(true);
    expect(isRetryableJob({ status: "cancelled" })).toBe(true);
  });

  it("refuses a job that is not finished, or that succeeded", () => {
    expect(isRetryableJob({ status: "ready" })).toBe(false);
    expect(isRetryableJob({ status: "downloading" })).toBe(false);
  });
});
