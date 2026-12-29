// The system's own voice typing, where it has one: Windows (the Win+H panel, TextInputHost.exe) and macOS
// (Dictation). Both type into whatever has the keyboard, so the caller focuses the prompt first. Linux has none, and
// uses our speech engine instead.
import { execFile } from "node:child_process";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

export const DictationOutcomeKind = {
  STARTED: "started",
  FAILED: "failed"
} as const;

export type DictationOutcome =
  | { readonly kind: typeof DictationOutcomeKind.STARTED }
  | {
      readonly kind: typeof DictationOutcomeKind.FAILED;
      readonly reason: string;
    };

/** Presses Win+H once the prompt has had a moment to take the keyboard. */
const WINDOWS_SCRIPT = `
Add-Type -Namespace Native -Name Keys -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);'
Start-Sleep -Milliseconds 150
$windows = 0x5B; $h = 0x48; $up = 2; $none = [System.UIntPtr]::Zero
[Native.Keys]::keybd_event($windows, 0, 0, $none)
[Native.Keys]::keybd_event($h, 0, 0, $none)
[Native.Keys]::keybd_event($h, 0, $up, $none)
[Native.Keys]::keybd_event($windows, 0, $up, $none)
`;

/** Chooses the IDE's own Edit > Start Dictation; macOS asks once to let the IDE control the computer. */
const MAC_SCRIPT = `tell application "System Events" to tell (first application process whose frontmost is true) to click (first menu item of menu 1 of menu bar item "Edit" of menu bar 1 whose name starts with "Start Dictation")`;

/** The program that opens the system's voice typing; undefined where the system has none. */
export function systemDictationCommand(platform: NodeJS.Platform) {
  switch (platform) {
    case NodePlatform.WINDOWS:
      return {
        file: "powershell.exe",
        args: [
          "-NoProfile",
          "-NonInteractive",
          "-EncodedCommand",
          Buffer.from(WINDOWS_SCRIPT, "utf16le").toString("base64")
        ]
      };
    case NodePlatform.MAC_OS:
      return {
        file: "osascript",
        args: ["-e", MAC_SCRIPT]
      };
    default:
      return undefined;
  }
}

/** The system's voice typing on `platform`; undefined where there is none. */
export function systemDictation(platform: NodeJS.Platform = process.platform) {
  const command = systemDictationCommand(platform);
  if (command === undefined) {
    return undefined;
  }

  const { file, args } = command;
  return {
    start() {
      return new Promise<DictationOutcome>(resolve => {
        execFile(file, args, { windowsHide: true }, error => {
          resolve(
            error === null
              ? { kind: DictationOutcomeKind.STARTED }
              : {
                  kind: DictationOutcomeKind.FAILED,
                  reason: error.message
                }
          );
        });
      });
    }
  };
}

/** The system's voice typing; see `systemDictation`. */
export type SystemDictation = NonNullable<ReturnType<typeof systemDictation>>;
