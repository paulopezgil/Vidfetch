import { describe, expect, it } from "vitest";
import { defaultFormat } from "./formats";

describe("defaultFormat", () => {
  it("opens the format menu on the music profile, not a video level", () => {
    // Regression for #32: the menu used to default to `normal` (720p), so
    // every music download needed a manual trip through the menu.
    expect(defaultFormat(false)).toBe("mp3");
  });

  it("keeps the music profile for an audio-only source", () => {
    expect(defaultFormat(true)).toBe("mp3");
  });
});
