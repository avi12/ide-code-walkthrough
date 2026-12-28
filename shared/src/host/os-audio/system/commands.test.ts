import { describe, expect, it } from "vitest";

import { filePlayerCommands } from "./commands.ts";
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
