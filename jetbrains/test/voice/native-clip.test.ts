import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  audioModule,
  connectedDevices,
  FakePlayer,
  fakeSettings,
  playerLog,
  settingsModule,
  TONE_AUDIO
} from "@/jetbrains/test/voice/audio-fakes.ts";

vi.mock("intellij-svelte/audio", () => audioModule);
vi.mock("@/jetbrains/src/config/plugin-settings.ts", () => settingsModule);
const reportClipFailure = vi.hoisted(() => vi.fn());
vi.mock("@/jetbrains/src/audio/audio-notices.ts", () => ({ reportClipFailure }));

const { createNativeClip, nativeClipHost } = await import("@/jetbrains/src/audio/native-clip.ts");

const HEADPHONES = "Headphones (USB)";
const SCREEN = "Screen (HDMI)";

beforeEach(() => {
  FakePlayer.instances.length = 0;
  playerLog.length = 0;
  connectedDevices.clear();
  fakeSettings.listeners.clear();
  fakeSettings.choose({});
});

async function playedClip() {
  const clip = createNativeClip({ audio: TONE_AUDIO });
  await clip.play();
  return {
    clip,
    player: FakePlayer.instances[0]
  };
}

describe("createNativeClip", () => {
  it("decodes the MP3 to PCM and hands it to the player before it plays", async () => {
    const { clip, player } = await playedClip();
    expect(player?.loaded).toMatchObject({
      sampleRate: 24_000,
      channels: 1
    });
    expect(playerLog).toEqual(["load", "play"]);
    expect(clip.paused).toBe(false);
  });

  it("follows the player's clock, pausing and the end", async () => {
    const { clip, player } = await playedClip();
    const heard: string[] = [];
    clip.addEventListener("pause", () => heard.push("pause"));
    clip.addEventListener("ended", () => heard.push("ended"));

    if (player) {
      player.currentTime = 0.12;
    }

    expect(clip.currentTime).toBe(0.12);
    clip.pause();
    player?.finish();
    expect(heard).toEqual(["pause", "ended"]);
    expect(clip.ended).toBe(true);
    clip.dispose();
    expect(player?.isClosed).toBe(true);
  });

  it("reports a clip that cannot be decoded, and its play rejects", async () => {
    const clip = createNativeClip({ audio: btoa("not audio") });
    await expect(clip.play()).rejects.toThrow();
    expect(reportClipFailure).toHaveBeenCalledOnce();
  });
});

describe("the audio output", () => {
  it("is the chosen device, and moves with the choice while the clip plays", async () => {
    connectedDevices.add(HEADPHONES).add(SCREEN);
    fakeSettings.choose({ "narration.outputDevice": HEADPHONES });
    const { clip, player } = await playedClip();
    expect(player?.sinkId).toBe(HEADPHONES);
    fakeSettings.choose({ "narration.outputDevice": SCREEN });
    await vi.waitFor(() => expect(player?.sinkId).toBe(SCREEN));
    fakeSettings.choose({ "narration.outputDevice": "" });
    await vi.waitFor(() => expect(player?.sinkId).toBe(""));
    expect(clip.paused).toBe(false);
    expect(playerLog).toEqual(["load", "play"]);
  });

  it("is the system's default while the chosen device is not connected", async () => {
    fakeSettings.choose({ "narration.outputDevice": HEADPHONES });
    const { player } = await playedClip();
    expect(player?.sinkId).toBe("");
    expect(player?.isPaused).toBe(false);
  });

  it("is let go of with the clip", async () => {
    const { clip } = await playedClip();
    expect(fakeSettings.listeners.size).toBe(1);
    clip.dispose();
    expect(fakeSettings.listeners.size).toBe(0);
  });
});

describe("nativeClipHost", () => {
  it("runs a frame later and not at all once cancelled", async () => {
    vi.useFakeTimers();
    const host = nativeClipHost();
    const kept = vi.fn();
    const dropped = vi.fn();
    host.requestFrame(kept);
    host.cancelFrame(host.requestFrame(dropped));
    await vi.advanceTimersByTimeAsync(100);
    expect(kept).toHaveBeenCalledOnce();
    expect(dropped).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
