import { describe, expect, it, vi } from "vitest";

import type { PcmClip } from "@/shared/src/audio/index.ts";
import { createHostClipPlayback } from "@/shared/src/host/audio/index.ts";
import { createFakePlayer, secondOfPcm } from "@/shared/src/host/os-audio/fakes.ts";
import type { ClipStateView } from "@/shared/src/protocol/index.ts";

interface Timer {
  readonly tick: () => void;
  isStopped: boolean;
}

function setUp(decode: (audio: Uint8Array) => Promise<PcmClip> = () => Promise.resolve(secondOfPcm())) {
  const player = createFakePlayer();
  const states: ClipStateView[] = [];
  const warnings: string[] = [];
  const timers: Timer[] = [];
  const playback = createHostClipPlayback({
    player,
    decode,
    post: state => states.push(state),
    warn: message => warnings.push(message),
    every({ tick }) {
      const timer = {
        tick,
        isStopped: false
      };
      timers.push(timer);
      return () => {
        timer.isStopped = true;
      };
    }
  });
  return {
    player,
    states,
    warnings,
    timers,
    playback
  };
}

const AUDIO = new Uint8Array([1]);

function settle() {
  return new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });
}

describe("HostClipPlayback", () => {
  it("loads a clip stopped at its start and says so", async () => {
    const { player, states, playback } = setUp();
    expect(
      await playback.load({
        clip: "step",
        audio: AUDIO
      })
    ).toEqual({ kind: "loaded" });
    expect(player.loaded).toBeDefined();
    expect(states.at(-1)).toEqual({
      clip: "step",
      isPlaying: false,
      isEnded: false,
      positionMs: 0
    });
  });

  it("reports a clip that cannot be read, naming why", async () => {
    const { playback, states } = setUp(() => Promise.reject(new Error("no frames")));
    const outcome = await playback.load({
      clip: "step",
      audio: AUDIO
    });
    expect(outcome.kind).toBe("failed");
    expect(outcome.kind === "failed" && outcome.message).toContain("no frames");
    expect(states).toEqual([]);
  });

  it("goes on from where it is when another output is chosen, and starts nothing that is paused", async () => {
    const { player, states, playback } = setUp();
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
    const seek = vi.spyOn(player, "seek");
    playback.moveOutput();
    expect(seek).not.toHaveBeenCalled();
    playback.handle({
      type: "clipPlay",
      clip: "step"
    });
    await settle();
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
    const { player, states, timers, playback } = setUp();
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
    playback.handle({
      type: "clipPlay",
      clip: "step"
    });
    await settle();
    expect(states.at(-1)?.isPlaying).toBe(true);
    expect(timers).toHaveLength(1);
    player.positionMs = 120;
    timers[0]?.tick();
    expect(states.at(-1)?.positionMs).toBe(120);
    playback.handle({
      type: "clipPause",
      clip: "step"
    });
    expect(states.at(-1)?.isPlaying).toBe(false);
    expect(timers[0]?.isStopped).toBe(true);
  });

  it("ignores a command for a clip it does not hold", async () => {
    const { player, playback } = setUp();
    await playback.load({
      clip: "answer-2",
      audio: AUDIO
    });
    playback.handle({
      type: "clipPlay",
      clip: "step"
    });
    await settle();
    expect(player.isPlaying).toBe(false);
  });

  it("seeks within the clip, in seconds", async () => {
    const { player, states, playback } = setUp();
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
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
    const { player, states, playback } = setUp();
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
    player.end();
    expect(states.at(-1)).toMatchObject({
      isEnded: true,
      isPlaying: false
    });
  });

  it("shows the reason natively when nothing can play", async () => {
    const { player, warnings, playback } = setUp();
    player.outcome = {
      kind: "unavailable",
      reason: "install paplay"
    };
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
    playback.handle({
      type: "clipPlay",
      clip: "step"
    });
    await settle();
    expect(warnings).toEqual(["install paplay"]);
  });

  it("forgets the clip when told to stop", async () => {
    const { states, playback } = setUp();
    await playback.load({
      clip: "step",
      audio: AUDIO
    });
    const before = states.length;
    playback.handle({
      type: "clipStop",
      clip: "step"
    });
    playback.handle({
      type: "clipPlay",
      clip: "step"
    });
    expect(states).toHaveLength(before);
  });
});
