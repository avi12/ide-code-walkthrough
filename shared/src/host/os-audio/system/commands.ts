import { type ClipPlayer, clipPlayerCommand } from "./clip-player.ts";
import { OsPlatform } from "./platform.ts";

/** One way to run a tool: the program looked up on the PATH and its arguments. */
export interface ToolCommand {
  readonly tool: string;
  readonly command: string;
  readonly args: readonly string[];
  /** How long it takes from its start to the first sound. */
  readonly latencyMs: number;
}

/** Estimates, not measured. */
const TOOL_LATENCY_MS = 80;
const POWERSHELL_LATENCY_MS = 350;

const FFPLAY_QUIET = ["-nodisp", "-autoexit", "-loglevel", "quiet"] as const;

function tool({ command, args }: { command: string; args: readonly string[] }) {
  return {
    tool: command,
    command,
    args,
    latencyMs: TOOL_LATENCY_MS
  };
}

function quotedForPowerShell(path: string) {
  return `'${path.replaceAll("'", "''")}'`;
}

/** The system's own tools that play one WAV file, best first, all on its default speakers. */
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
          ],
          latencyMs: POWERSHELL_LATENCY_MS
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

/** Everything that plays one WAV file: our own player on the chosen device where it ships, then the system's tools. */
export function playerCommands({
  platform,
  file,
  clipPlayer
}: Parameters<typeof filePlayerCommands>[0] & { clipPlayer: ClipPlayer | undefined }) {
  const tools = filePlayerCommands({
    platform,
    file
  });
  return clipPlayer === undefined
    ? tools
    : [
        clipPlayerCommand({
          player: clipPlayer,
          file
        }),
        ...tools
      ];
}

/** The names to offer when none of the commands could start: `paplay, aplay, ffplay`. */
export function toolNames(commands: readonly ToolCommand[]) {
  return [...new Set(commands.map(({ tool: name }) => name))].join(", ");
}
