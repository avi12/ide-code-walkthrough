import { beforeEach, describe, expect, it, vi } from "vitest";

import { audioModule, FakePlayer, playerLog, settingsModule, TONE_AUDIO } from "@/jetbrains/test/voice/audio-fakes.ts";

vi.mock("intellij-svelte/audio", () => audioModule);
vi.mock("@/jetbrains/src/config/plugin-settings.ts", () => settingsModule);

const { PreviewPlayback } = await import("@/jetbrains/src/audio/preview-playback.svelte.ts");

beforeEach(() => {
  FakePlayer.instances.length = 0;
  playerLog.length = 0;
});

async function started() {
  const playback = new PreviewPlayback();
  playback.start(TONE_AUDIO);
  await vi.waitFor(() => expect(playback.isPlaying).toBe(true));
  return playback;
}

describe("the sample of a voice", () => {
  it("is silent until it is asked for, and pauses and goes on", async () => {
    expect(new PreviewPlayback().isPlaying).toBe(false);
    expect(FakePlayer.instances).toHaveLength(0);
    const playback = await started();
    playback.toggle();
    expect(playback.isPlaying).toBe(false);
    playback.toggle();
    await vi.waitFor(() => expect(playback.isPlaying).toBe(true));
    expect(playerLog).toEqual(["load", "play", "pause", "play"]);
  });

  it("plays again from its start on a line of its own, whatever the one before still says", async () => {
    const playback = await started();
    const [first] = FakePlayer.instances;
    playback.restart();
    await vi.waitFor(() => expect(playback.isPlaying).toBe(true));
    expect(first?.isClosed).toBe(true);
    first?.finish();
    expect(playback.isPlaying).toBe(true);
    expect(playback.isEnded).toBe(false);
  });

  it("ends with the page", async () => {
    const playback = await started();
    playback.stop();
    expect(playback.isPlaying).toBe(false);
    expect(FakePlayer.instances[0]?.isClosed).toBe(true);
    playback.toggle();
    expect(playerLog).toEqual(["load", "play"]);
  });
});
