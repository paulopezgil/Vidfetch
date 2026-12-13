import { describe, expect, it } from "vitest";
import type { DownloadJob } from "../types/v2";
import { isAudioJob, jobItemNoun } from "./jobs";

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
