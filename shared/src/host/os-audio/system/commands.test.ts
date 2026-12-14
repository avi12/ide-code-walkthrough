import { describe, expect, it } from "vitest";

import { filePlayerCommands, recorderCommands, toolNames } from "./commands.ts";
import { OsPlatform, osPlatformOf } from "./platform.ts";

describe("osPlatformOf", () => {
  it.each([
    ["win32", OsPlatform.WINDOWS],
    ["darwin", OsPlatform.MACOS],
    ["linux", OsPlatform.LINUX],
    ["freebsd", OsPlatform.LINUX]
  ])("maps %s to %s", (nodePlatform, expected) => {
    expect(osPlatformOf(nodePlatform)).toBe(expected);
  });
});

describe("filePlayerCommands", () => {
  it("plays a WAV with PowerShell on Windows, quoting a path with an apostrophe", () => {
    const [command] = filePlayerCommands({
      platform: OsPlatform.WINDOWS,
      file: "C:\\Users\\O'Neil\\a.wav"
    });
    expect(command?.command).toBe("powershell.exe");
    expect(command?.args.at(-1)).toContain("SoundPlayer 'C:\\Users\\O''Neil\\a.wav'");
  });

  it("tries afplay first on macOS", () => {
    expect(
      filePlayerCommands({
        platform: OsPlatform.MACOS,
        file: "a.wav"
      })[0]
    ).toMatchObject({
      command: "afplay",
      args: ["a.wav"]
    });
  });

  it("offers paplay, aplay and ffplay on Linux, in that order", () => {
    const commands = filePlayerCommands({
      platform: OsPlatform.LINUX,
      file: "a.wav"
    });
    expect(commands.map(({ command }) => command)).toEqual(["paplay", "aplay", "ffplay"]);
  });
});

describe("recorderCommands", () => {
  it("records 16 kHz mono raw PCM with arecord on Linux", () => {
    const [arecord] = recorderCommands({
      platform: OsPlatform.LINUX,
      sampleRate: 16_000,
      script: ""
    });
    expect(arecord?.args.join(" ")).toBe("-q -t raw -f S16_LE -r 16000 -c 1");
  });

  it("runs the helper script with the rate on Windows", () => {
    const [powershell] = recorderCommands({
      platform: OsPlatform.WINDOWS,
      sampleRate: 16_000,
      script: "mic.ps1"
    });
    expect(powershell?.args.slice(-3)).toEqual(["-File", "mic.ps1", "16000"]);
  });

  it("falls back to ffmpeg on macOS when sox is missing", () => {
    const commands = recorderCommands({
      platform: OsPlatform.MACOS,
      sampleRate: 16_000,
      script: ""
    });
    expect(toolNames(commands)).toBe("rec, ffmpeg");
  });
});
