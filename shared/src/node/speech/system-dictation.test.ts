import { describe, expect, it } from "vitest";

import { systemDictation, systemDictationCommand } from "./system-dictation.ts";

describe("the system's voice typing", () => {
  it("presses Win+H on Windows", () => {
    const command = systemDictationCommand("win32");
    const script = Buffer.from(command?.args.at(-1) ?? "", "base64").toString("utf16le");
    expect(command?.file).toBe("powershell.exe");
    expect(script).toContain("keybd_event($windows, 0, 0, $none)");
  });

  it("starts Dictation on macOS", () => {
    expect(systemDictationCommand("darwin")?.file).toBe("osascript");
  });

  it("is absent on Linux, which uses our speech engine", () => {
    expect(systemDictation("linux")).toBeUndefined();
  });
});
