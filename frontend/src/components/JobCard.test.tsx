import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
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
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    started_at: "2026-01-01T00:00:00Z",
    completed_at: null,
    ...overrides,
  };
}

function render(job: DownloadJob): string {
  return renderToStaticMarkup(<JobCard job={job} />);
}

/** The first tag in `markup` containing `needle`, e.g. `aria-label="…"`. */
function tagContaining(markup: string, needle: string): string {
  const tags = markup.match(/<[a-zA-Z][^>]*>/g) ?? [];
  const tag = tags.find((candidate) => candidate.includes(needle));
  if (!tag) throw new Error(`no tag containing ${needle} in markup:\n${markup}`);
  return tag;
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
