// @vitest-environment happy-dom
/**
 * DOM tests for the preview dialog's failure path.
 *
 * The round-1 review found that the IFrame API *replaces* the mount node with
 * an <iframe> in the real DOM, so conditionally removing that node crashed
 * React with NotFoundError. SSR and react-test-renderer cannot reproduce
 * this; happy-dom can. The fake player below mimics the replacement exactly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react-dom/test-utils";
import { createRoot, type Root } from "react-dom/client";
import { translate } from "../i18n";
import type { SearchResult } from "../types/v2";

vi.mock("../player/PlayerProvider", () => ({
  usePlayer: () => ({ isPlaying: false, togglePlay: vi.fn() }),
}));

import YouTubePreviewDialog from "./YouTubePreviewDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

interface FakePlayerOptions {
  videoId: string;
  events: { onError?: () => void };
}

const constructed: FakePlayerOptions[] = [];
let latestEvents: { onError?: () => void } = {};

/** Mimics the real IFrame API: the mount node is replaced by an iframe. */
class FakePlayer {
  constructor(element: HTMLElement, options: FakePlayerOptions) {
    constructed.push(options);
    latestEvents = options.events;
    const iframe = document.createElement("iframe");
    element.replaceWith(iframe);
  }

  destroy() {}
}

function result(): SearchResult {
  return {
    video_id: "abc12345678",
    canonical_id: "youtube:abc12345678",
    title: "A song",
    channel: "A channel",
    duration_seconds: 322,
    thumbnail_url: null,
    webpage_url: "https://www.youtube.com/watch?v=abc12345678",
  };
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  constructed.length = 0;
  latestEvents = {};
  (window as unknown as { YT: unknown }).YT = { Player: FakePlayer };
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function renderDialog(resultValue: SearchResult | null) {
  await act(async () => {
    root.render(
      <YouTubePreviewDialog result={resultValue} onClose={() => {}} />,
    );
  });
}

describe("YouTubePreviewDialog (real DOM)", () => {
  it("renders nothing when closed", async () => {
    await renderDialog(null);
    expect(container.innerHTML).toBe("");
  });

  it("survives the embed-refused path without crashing React", async () => {
    await renderDialog(result());
    expect(constructed).toHaveLength(1);
    // The fake player replaced the mount div with an iframe, as the real
    // IFrame API does.
    expect(container.querySelector("iframe")).not.toBeNull();

    // The embed is refused: the player fires onError.
    await act(async () => {
      latestEvents.onError?.();
    });

    // No NotFoundError, and the fallback message is shown instead of a
    // black rectangle.
    expect(container.textContent).toContain(translate("search.previewBlocked"));
    expect(container.textContent).toContain(translate("search.openOnYouTube"));
    // The player stays mounted (hidden), so React never removes the node
    // the IFrame API replaced.
    expect(container.querySelector(".hidden iframe")).not.toBeNull();
  });

  it("reopening after close builds the player on a fresh mount node", async () => {
    await renderDialog(result());
    expect(constructed).toHaveLength(1);

    await renderDialog(null);
    expect(container.innerHTML).toBe("");

    await renderDialog(result());
    expect(constructed).toHaveLength(2);
    expect(container.querySelector("iframe")).not.toBeNull();
  });
});
