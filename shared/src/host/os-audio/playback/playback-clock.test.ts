import { describe, expect, it } from "vitest";

import { createPlaybackClock } from "@/shared/src/host/os-audio/playback/playback-clock.ts";

describe("PlaybackClock", () => {
  it("counts from where it started, after the player's start-up", () => {
    const time = { now: 1000 };
    const clock = createPlaybackClock({
      now: () => time.now,
      latencyMs: 100
    });
    clock.start(500);
    time.now += 50;
    expect(clock.position()).toBe(500);
    time.now += 350;
    expect(clock.position()).toBe(800);
    expect(clock.isRunning()).toBe(true);
  });

  it("holds the position when paused and when stopped at one", () => {
    const time = { now: 0 };
    const clock = createPlaybackClock({ now: () => time.now });
    clock.start(0);
    time.now = 200;
    clock.pause();
    time.now = 900;
    expect(clock.position()).toBe(200);
    expect(clock.isRunning()).toBe(false);
    clock.stopAt(40);
    expect(clock.position()).toBe(40);
  });
});
