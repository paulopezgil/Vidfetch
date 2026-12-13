import { describe, expect, it } from "vitest";
import type { InfoResult } from "../types";
import { dashboardReducer, initialDashboardState } from "./dashboardState";

const URL = "https://example.test/watch?v=1";

const PREVIEW: InfoResult = {
  type: "video",
  title: "A video",
  duration: 212,
  formats: { heights: [720], has_720p: true, has_audio: true },
};

/** The page after a preview resolved from `URL`. */
const WITH_PREVIEW = dashboardReducer(initialDashboardState, {
  type: "preview",
  url: URL,
  info: PREVIEW,
});

describe("dashboardReducer", () => {
  it("shows the URL in the field as it is typed", () => {
    const state = dashboardReducer(initialDashboardState, {
      type: "typing",
      url: "https://example.test/w",
    });

    expect(state.url).toBe("https://example.test/w");
    // Typing alone never resolves a preview, so downloading stays impossible.
    expect(state.submittedUrl).toBe("");
    expect(state.info).toBeNull();
  });

  it("keeps the resolved preview and the URL it came from", () => {
    expect(WITH_PREVIEW.url).toBe(URL);
    expect(WITH_PREVIEW.submittedUrl).toBe(URL);
    expect(WITH_PREVIEW.info).toEqual(PREVIEW);
    expect(WITH_PREVIEW.infoError).toBeNull();
  });

  it("clears the URL and the preview once a download starts", () => {
    // Regression for #32: after a download the user must land back on an empty
    // field, ready for the next paste — not on the URL that just finished.
    const state = dashboardReducer(WITH_PREVIEW, { type: "downloadStarted" });

    expect(state.url).toBe("");
    expect(state.submittedUrl).toBe("");
    expect(state.info).toBeNull();
    expect(state.infoError).toBeNull();
  });

  it("keeps the preview when fetching its metadata failed", () => {
    const state = dashboardReducer(WITH_PREVIEW, {
      type: "previewFailed",
      url: URL,
      message: "nope",
    });

    expect(state.info).toBeNull();
    expect(state.infoError).toBe("nope");
    // The URL stays in the field so the same paste can be retried.
    expect(state.url).toBe(URL);
  });
});
