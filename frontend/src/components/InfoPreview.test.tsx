import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { InfoResult } from "../types";
import { translate } from "../i18n";
import InfoPreview from "./InfoPreview";

/** `format.qualityAria` as the preview shows it for the music profile. */
const MUSIC_QUALITY_ARIA = translate("format.qualityAria", {
  quality: translate("format.music"),
});

/** `format.qualityAria` as the preview would show it for the `normal` level. */
const NORMAL_QUALITY_ARIA = translate("format.qualityAria", {
  quality: translate("format.normal"),
});

/** A single source reporting 720p: it can produce video, so nothing is forced. */
const VIDEO_SOURCE: InfoResult = {
  type: "video",
  title: "A video",
  channel: "A channel",
  duration: 212,
  formats: { heights: [720, 360], has_720p: true, has_audio: true },
};

/** A single source reporting audio but no height: music is its only output. */
const AUDIO_ONLY_SOURCE: InfoResult = {
  type: "video",
  title: "A song",
  channel: "An artist",
  duration: 183,
  formats: { heights: [], has_720p: false, has_audio: true },
};

function render(info: InfoResult): string {
  return renderToStaticMarkup(
    <InfoPreview info={info} submitting={false} onDownload={() => {}} />,
  );
}

/** The first tag in `markup` containing `needle`, e.g. `role="switch"`. */
function tagContaining(markup: string, needle: string): string {
  const tags = markup.match(/<[a-zA-Z][^>]*>/g) ?? [];
  const tag = tags.find((candidate) => candidate.includes(needle));
  if (!tag) throw new Error(`no tag containing ${needle} in markup:\n${markup}`);
  return tag;
}

describe("InfoPreview format wiring", () => {
  it("opens a video source on the music profile", () => {
    // Regression for #32: the menu used to open on `normal` (720p), so every
    // music download needed a trip through the menu first. The trigger names
    // the profile the preview will submit, so this fails as soon as the
    // component stops asking `defaultFormat`.
    const markup = render(VIDEO_SOURCE);

    expect(tagContaining(markup, 'aria-haspopup="menu"')).toContain(
      MUSIC_QUALITY_ARIA,
    );
    expect(markup).not.toContain(NORMAL_QUALITY_ARIA);
  });

  it("keeps an audio-only source on music even if the state held a video level", () => {
    // An audio-only source cannot produce video, so the preview must submit
    // `mp3` whatever the menu state says. Audio profiles never carry
    // subtitles, which is what the disabled switch proves: it is derived from
    // the resolved profile, not from the menu state.
    const markup = render(AUDIO_ONLY_SOURCE);

    expect(markup).toContain(MUSIC_QUALITY_ARIA);
    expect(tagContaining(markup, 'role="switch"')).toContain('disabled=""');
  });

  it("offers no video level at all for an audio-only source", () => {
    // Music is the only profile an audio-only source can produce, so the
    // preview replaces the quality menu with a static chip instead of offering
    // levels that would be ignored.
    const markup = render(AUDIO_ONLY_SOURCE);

    expect(markup).not.toContain('aria-haspopup="menu"');
    expect(markup).not.toContain(translate("format.normal"));
    expect(markup).not.toContain(translate("format.max"));
  });
});
