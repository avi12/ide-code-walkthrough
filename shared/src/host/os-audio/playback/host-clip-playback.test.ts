import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PcmClip } from "@/shared/src/audio/index.ts";
import { createHostClipPlayback } from "@/shared/src/host/audio/index.ts";
import { createFakePlayer, secondOfPcm } from "@/shared/src/host/os-audio/fakes.ts";
import { STEP_CLIP } from "@/shared/src/protocol/index.ts";
import type { ClipId, ClipStateView } from "@/shared/src/protocol/index.ts";

const AUDIO = new Uint8Array([1]);

function setUp(decode: (audio: Uint8Array) => Promise<PcmClip> = () => Promise.resolve(secondOfPcm())) {
  const player = createFakePlayer();
  const states: ClipStateView[] = [];
  const warnings: string[] = [];
  const playback = createHostClipPlayback({
    player,
    decode,
    post: state => states.push(state),
    warn: message => warnings.push(message)
  });
  return {
    player,
    states,
    warnings,
    playback,
    load: (clip: ClipId = STEP_CLIP) =>
      playback.load({
        clip,
        audio: AUDIO
      }),
    /** Asks for the step's clip to play. */
    play() {
      playback.handle({
        type: "clipPlay",
        clip: STEP_CLIP
      });
      return settle();
    }
  };
}

function settle() {
  return vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("HostClipPlayback", () => {
  it("loads a clip stopped at its start and says so", async () => {
    const { player, states, load } = setUp();
    expect(await load()).toEqual({ kind: "loaded" });
    expect(player.loaded).toBeDefined();
    expect(states.at(-1)).toEqual({
      clip: "step",
      isPlaying: false,
      isEnded: false,
      positionMs: 0
    });
  });

  it("reports a clip that cannot be read, naming why", async () => {
    const { states, load } = setUp(() => Promise.reject(new Error("no frames")));
    const outcome = await load();
    expect(outcome.kind).toBe("failed");
    expect(outcome.kind === "failed" && outcome.message).toContain("no frames");
    expect(states).toEqual([]);
  });

  it("goes on from where it is when another output is chosen, and starts nothing that is paused", async () => {
    const { player, states, playback, load, play } = setUp();
    await load();
    const seek = vi.spyOn(player, "seek");
    playback.moveOutput();
    expect(seek).not.toHaveBeenCalled();
    await play();
    player.positionMs = 300;
    playback.moveOutput();
    await settle();
    expect(seek).toHaveBeenCalledExactlyOnceWith(300);
    expect(states.at(-1)).toMatchObject({
      isPlaying: true,
      positionMs: 300
    });
  });

  it("plays on request and reports the position about ten times a second until it stops", async () => {
    const { player, states, playback, load, play } = setUp();
    await load();
    await play();
    expect(states.at(-1)?.isPlaying).toBe(true);
    player.positionMs = 120;
    vi.advanceTimersByTime(100);
    expect(states.at(-1)?.positionMs).toBe(120);
    playback.handle({
      type: "clipPause",
      clip: "step"
    });
    expect(states.at(-1)?.isPlaying).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores a command for a clip it does not hold", async () => {
    const { player, load, play } = setUp();
    await load("answer-2");
    await play();
    expect(player.isPlaying).toBe(false);
  });

  it("seeks within the clip, in seconds", async () => {
    const { player, states, playback, load } = setUp();
    await load();
    playback.handle({
      type: "clipSeek",
      clip: "step",
      seconds: 0.4
    });
    await settle();
    expect(player.positionMs).toBe(400);
    expect(states.at(-1)?.positionMs).toBe(400);
  });

  it("says the clip ended", async () => {
    const { player, states, load } = setUp();
    await load();
    player.end();
    expect(states.at(-1)).toMatchObject({
      isEnded: true,
      isPlaying: false
    });
  });

  it("shows the reason natively when nothing can play", async () => {
    const { player, warnings, load, play } = setUp();
    player.outcome = {
      kind: "unavailable",
      reason: "install paplay"
    };
    await load();
    await play();
    expect(warnings).toEqual(["install paplay"]);
  });

  it("forgets the clip when told to stop", async () => {
    const { states, playback, load, play } = setUp();
    await load();
    const before = states.length;
    playback.handle({
      type: "clipStop",
      clip: "step"
    });
    await play();
    expect(states).toHaveLength(before);
  });
});
