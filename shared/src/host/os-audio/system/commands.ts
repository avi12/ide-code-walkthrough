import { OsPlatform } from "./platform.ts";

/** One way to run a tool: the program looked up on the PATH and its arguments. */
export interface ToolCommand {
  readonly tool: string;
  readonly command: string;
  readonly args: readonly string[];
}

const FFPLAY_QUIET = ["-nodisp", "-autoexit", "-loglevel", "quiet"] as const;

function tool({ command, args }: { command: string; args: readonly string[] }) {
  return {
    tool: command,
    command,
    args
  };
}

function quotedForPowerShell(path: string) {
  return `'${path.replaceAll("'", "''")}'`;
}

/** The tools that play one WAV file, best first; the first the system has is used. */
export function filePlayerCommands({ platform, file }: { platform: OsPlatform; file: string }) {
  switch (platform) {
    case OsPlatform.WINDOWS:
      return [
        {
          tool: "PowerShell",
          command: "powershell.exe",
          args: [
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            `(New-Object System.Media.SoundPlayer ${quotedForPowerShell(file)}).PlaySync()`
          ]
        }
      ];
    case OsPlatform.MACOS:
      return [
        tool({
          command: "afplay",
          args: [file]
        }),
        tool({
          command: "ffplay",
          args: [...FFPLAY_QUIET, file]
        })
      ];
    case OsPlatform.LINUX:
      return [
        tool({
          command: "paplay",
          args: [file]
        }),
        tool({
          command: "aplay",
          args: ["-q", file]
        }),
        tool({
          command: "ffplay",
          args: [...FFPLAY_QUIET, file]
        })
      ];
  }
}

/** The names to offer when none of the commands could start: `paplay, aplay, ffplay`. */
export function toolNames(commands: readonly ToolCommand[]) {
  return [...new Set(commands.map(({ tool: name }) => name))].join(", ");
}
