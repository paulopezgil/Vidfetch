import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { DownloadJob } from "../types/v2";
import { translate } from "../i18n";
import JobCard from "./JobCard";

function makeJob(overrides: Partial<DownloadJob> = {}): DownloadJob {
  return {
    id: "job-1",
    user_id: "user-1",
    asset_id: null,
    playlist_id: null,
    kind: "playlist",
    source_url: "https://example.test/playlist",
    title: "A playlist",
    options_hash: "hash",
    format_selector: "mp3",
    status: "downloading",
    progress: 40,
    downloaded_bytes: 1024,
    total_bytes: 4096,
    speed: 0,
    eta_seconds: null,
    error: "",
    attempts: 0,
    cancel_requested: false,
    item_index: 2,
    item_count: 3,
    current_item_title: "",
    current_item_progress: 50,
    ready_item_count: 0,
    failed_item_count: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    started_at: "2026-01-01T00:00:00Z",
    completed_at: null,
    ...overrides,
  };
}

function render(job: DownloadJob, props: Record<string, unknown> = {}): string {
  // A playlist job links to its playlist page, which needs a router.
  return renderToStaticMarkup(
    <MemoryRouter>
      <JobCard job={job} {...props} />
    </MemoryRouter>,
  );
}

describe("JobCard item wording", () => {
  it("calls the items of a music download songs", () => {
    // Regression for #32: an MP3 playlist download read as "Vídeo 3 de 12",
    // which misnames what the music profile produces.
    const markup = render(makeJob({ format_selector: "mp3" }));

    expect(markup).toContain(
      translate("job.songOf", { index: 2, total: 3 }),
    );
    expect(markup).not.toContain(
      translate("job.videoOf", { index: 2, total: 3 }),
    );
  });

  it("keeps video wording for a video-quality download", () => {
    const markup = render(makeJob({ format_selector: "normal" }));

    expect(markup).toContain(
      translate("job.videoOf", { index: 2, total: 3 }),
    );
    expect(markup).not.toContain(
      translate("job.songOf", { index: 2, total: 3 }),
    );
  });

  it("names the per-item progress bar after the item noun", () => {
    const songs = render(makeJob({ format_selector: "mp3" }));
    const videos = render(makeJob({ format_selector: "normal" }));

    expect(songs).toContain(translate("job.songProgressAria", { index: 2 }));
    expect(songs).not.toContain(translate("job.itemProgressAria", { index: 2 }));
    expect(videos).toContain(translate("job.itemProgressAria", { index: 2 }));
    expect(videos).not.toContain(translate("job.songProgressAria", { index: 2 }));
  });

  it("counts the items of a music download as songs", () => {
    const markup = render(makeJob({ format_selector: "mp3" }));

    expect(markup).toContain(
      translate("info.songCountMany", { count: 3 }),
    );
    expect(markup).not.toContain(
      translate("info.videoCountMany", { count: 3 }),
    );
  });
});

describe("JobCard failed-download actions", () => {
  const noop = () => {};

  it("offers retry and delete on a failed download", () => {
    // #49: a failed download used to be a dead end in the Downloads tab.
    const markup = render(
      makeJob({ status: "failed", kind: "video", error: "Network error" }),
      { onRetry: noop, onDelete: noop },
    );

    expect(markup).toContain(translate("common.retry"));
    expect(markup).toContain(translate("common.delete"));
    expect(markup).toContain(
      translate("job.retryAria", { title: "A playlist" }),
    );
    expect(markup).toContain(
      translate("job.deleteAria", { title: "A playlist" }),
    );
  });

  it("shows the server's reason instead of the generic failure copy", () => {
    const markup = render(
      makeJob({ status: "failed", error: "The video is unavailable." }),
      { onRetry: noop, onDelete: noop },
    );

    expect(markup).toContain("The video is unavailable.");
    expect(markup).not.toContain(translate("job.failed"));
  });

  it("keeps a failed card action-free when the page passes no handlers", () => {
    const markup = render(makeJob({ status: "failed" }));

    expect(markup).not.toContain(translate("common.retry"));
    expect(markup).not.toContain(translate("common.delete"));
  });
});

describe("JobCard playlist tally", () => {
  const finished = {
    status: "ready" as const,
    kind: "playlist" as const,
    playlist_id: "pl-1",
    item_count: 12,
    progress: 100,
  };

  it("counts the ready items of a partial playlist", () => {
    const markup = render(
      makeJob({ ...finished, ready_item_count: 7, failed_item_count: 1 }),
    );

    expect(markup).toContain(
      translate("job.playlistTally", { ready: 7, total: 12 }),
    );
    // Amber, not green: one song of the playlist did not download.
    expect(markup).toContain(
      `bg-warning-container text-on-warning-container" title="${translate(
        "job.playlistTallyAria",
        { ready: 7, total: 12 },
      )}"`,
    );
  });

  it("marks a fully downloaded playlist as complete", () => {
    const markup = render(
      makeJob({ ...finished, ready_item_count: 12, failed_item_count: 0 }),
    );

    expect(markup).toContain(
      `bg-success-container text-on-success-container" title="${translate(
        "job.playlistTallyAria",
        { ready: 12, total: 12 },
      )}"`,
    );
  });

  it("opens the playlist page from the card title", () => {
    const markup = render(makeJob({ ...finished, ready_item_count: 12 }));

    expect(markup).toContain('href="/imported/pl-1"');
  });

  it("hides the item list until the page offers a per-item retry", () => {
    const withoutHandler = render(makeJob(finished));
    const withHandler = render(makeJob(finished), { onRetryItem: () => {} });

    expect(withoutHandler).not.toContain(translate("job.showItems"));
    expect(withHandler).toContain(translate("job.showItems"));
  });
});
