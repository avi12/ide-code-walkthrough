import { describe, expect, it } from "vitest";

import { createFakeFiles, createFakeRunner, secondOfPcm } from "@/shared/src/host/os-audio/fakes.ts";
import { createOsPlayer } from "@/shared/src/host/os-audio/playback/os-player.ts";
import { OsPlatform } from "@/shared/src/host/os-audio/system/platform.ts";

const LINUX_LATENCY_MS = 80;
const WAV_HEADER_BYTES = 44;

function setUp(installed: readonly string[]) {
  const time = { now: 0 };
  const runner = createFakeRunner(installed);
  const files = createFakeFiles();
  const player = createOsPlayer({
    platform: OsPlatform.LINUX,
    runner,
    files,
    now: () => time.now
  });
  player.load(secondOfPcm());
  return {
    time,
    runner,
    files,
    player
  };
}

describe("OsPlayer", () => {
  it("plays through the first tool the system has", async () => {
    const { runner, player } = setUp(["aplay"]);
    expect(await player.play()).toEqual({ kind: "playing" });
    expect(runner.started.map(({ command }) => command.command)).toEqual(["aplay"]);
    expect(player.isPlaying).toBe(true);
  });

  it("says which tools to install when it has none", async () => {
    const { player } = setUp([]);
    const outcome = await player.play();
    expect(outcome.kind).toBe("unavailable");
    expect(outcome.kind === "unavailable" && outcome.reason).toContain("paplay, aplay, ffplay");
    expect(player.isPlaying).toBe(false);
  });

  it("follows the clock while playing and keeps the position when paused", async () => {
    const { time, runner, player } = setUp(["paplay"]);
    await player.play();
    time.now = LINUX_LATENCY_MS + 300;
    expect(player.positionMs).toBe(300);
    player.pause();
    time.now = 5000;
    expect(player.positionMs).toBe(300);
    expect(runner.started[0]?.process.isKilled).toBe(true);
    expect(player.isPlaying).toBe(false);
  });

  it("plays on from the paused position with the rest of the audio", async () => {
    const { time, runner, files, player } = setUp(["paplay"]);
    await player.play();
    time.now = LINUX_LATENCY_MS + 400;
    player.pause();
    await player.play();
    expect(runner.started).toHaveLength(2);
    // 1 kHz mono 16-bit: 600 ms left is 1200 bytes
    expect(files.written[1]?.bytes.length).toBe(WAV_HEADER_BYTES + 1200);
  });

  it("restarts the player at the moment it is seeked to when it was playing", async () => {
    const { runner, files, player } = setUp(["paplay"]);
    await player.play();
    await player.seek(250);
    expect(runner.started).toHaveLength(2);
    expect(runner.started[0]?.process.isKilled).toBe(true);
    expect(files.written[1]?.bytes.length).toBe(WAV_HEADER_BYTES + 1500);
    expect(player.positionMs).toBe(250);
  });

  it("tells it ended when the player finishes by itself, and not when it was stopped", async () => {
    const { runner, player } = setUp(["paplay"]);
    const ended = { count: 0 };
    player.onEnded(() => {
      ended.count += 1;
    });
    await player.play();
    player.pause();
    expect(ended.count).toBe(0);
    await player.play();
    runner.started[1]?.process.finish({
      code: 0,
      stderr: ""
    });
    expect(ended.count).toBe(1);
    expect(player.isPlaying).toBe(false);
    expect(player.positionMs).toBe(1000);
  });

  it("removes the file once its player is done", async () => {
    const { runner, files, player } = setUp(["paplay"]);
    await player.play();
    runner.started[0]?.process.finish({
      code: 0,
      stderr: ""
    });
    expect(files.removed).toContain("/tmp/0.wav");
  });
});
