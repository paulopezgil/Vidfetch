import { describe, expect, it } from "vitest";
import { defaultFormat, resolveFormat } from "./formats";

describe("defaultFormat", () => {
  it("opens the format menu on the music profile, not a video level", () => {
    // Regression for #32: the menu used to default to `normal` (720p), so
    // every music download needed a manual trip through the menu. A normal
    // source goes through `resolveFormat(false, DEFAULT_FORMAT)` unchanged, so
    // this is what pins `DEFAULT_FORMAT` itself.
    expect(defaultFormat(false)).toBe("mp3");
  });
});

describe("resolveFormat", () => {
  it("keeps the selected profile for a source that has video", () => {
    expect(resolveFormat(false, "max")).toBe("max");
    expect(resolveFormat(false, "min")).toBe("min");
  });

  it("forces the music profile for an audio-only source", () => {
    // An audio-only source cannot produce video, so a stale video level in the
    // menu state must never reach the request.
    expect(resolveFormat(true, "max")).toBe("mp3");
    expect(resolveFormat(true, "normal")).toBe("mp3");
  });
});
