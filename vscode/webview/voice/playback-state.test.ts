import { describe, expect, it } from "vitest";

import { PlaybackState } from "./playback-state.ts";

describe("PlaybackState", () => {
  it("starts on the first chunk and stops after the last one ends", () => {
    const state = new PlaybackState();
    expect(state.chunkQueued()).toBe(true);
    expect(state.chunkQueued()).toBe(false);
    expect(state.chunkEnded()).toBe(false);
    expect(state.chunkEnded()).toBe(true);
  });

  it("an ended chunk the speakers no longer owe changes nothing", () => {
    const state = new PlaybackState();
    expect(state.chunkEnded()).toBe(false);
  });

  it("clearing reports whether anything was playing, and later ends do not stop it twice", () => {
    const state = new PlaybackState();
    expect(state.cleared()).toBe(false);
    state.chunkQueued();
    state.chunkQueued();
    expect(state.cleared()).toBe(true);
    expect(state.chunkEnded()).toBe(false);
  });
});
