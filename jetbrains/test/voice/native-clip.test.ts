import { beforeEach, describe, expect, it, vi } from "vitest";

import { audioModule, FakePlayer, playerLog, TONE_AUDIO } from "@/jetbrains/test/voice/audio-fakes.ts";

vi.mock("intellij-svelte/audio", () => audioModule);

const { createNativeClip, nativeClipHost } = await import("@/jetbrains/src/audio/native-clip.ts");

beforeEach(() => {
  FakePlayer.instances.length = 0;
  playerLog.length = 0;
});

describe("createNativeClip", () => {
  it("decodes the MP3 to PCM and hands it to the player before it plays", async () => {
    const clip = createNativeClip({
      clip: {
        audio: TONE_AUDIO
      },
      onFailure: vi.fn()
    });
    await clip.play();
    const [player] = FakePlayer.instances;
    expect(player?.loaded).toMatchObject({
      sampleRate: 24_000,
      channels: 1
    });
    expect(playerLog).toEqual(["load", "play"]);
    expect(clip.paused).toBe(false);
  });

  it("follows the player's clock, pausing and the end", async () => {
    const clip = createNativeClip({
      clip: {
        audio: TONE_AUDIO
      },
      onFailure: vi.fn()
    });
    await clip.play();
    const [player] = FakePlayer.instances;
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
    const onFailure = vi.fn();
    const clip = createNativeClip({
      clip: {
        audio: btoa("not audio")
      },
      onFailure
    });
    await expect(clip.play()).rejects.toThrow();
    expect(onFailure).toHaveBeenCalledOnce();
  });
});

describe("nativeClipHost", () => {
  it("runs a frame later and not at all once cancelled", async () => {
    vi.useFakeTimers();
    const host = nativeClipHost(vi.fn());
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
