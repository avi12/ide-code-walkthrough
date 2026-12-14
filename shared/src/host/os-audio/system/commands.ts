import { OsPlatform } from "./platform.ts";

/** One way to run a tool: the program looked up on the PATH and its arguments. */
export interface ToolCommand {
  readonly tool: string;
  readonly command: string;
  readonly args: readonly string[];
}

const POWERSHELL = "powershell.exe";
const POWERSHELL_FLAGS = ["-NoProfile", "-NonInteractive"] as const;
const FFPLAY_QUIET = ["-nodisp", "-autoexit", "-loglevel", "quiet"] as const;
const SOX_RAW = ["-t", "raw", "-b", "16", "-e", "signed-integer", "-c", "1"] as const;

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
          command: POWERSHELL,
          args: [
            ...POWERSHELL_FLAGS,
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

/** The tools that write raw 16-bit mono PCM of the microphone to standard output. */
export function recorderCommands({
  platform,
  sampleRate,
  script
}: {
  platform: OsPlatform;
  sampleRate: number;
  script: string;
}) {
  const rate = String(sampleRate);
  switch (platform) {
    case OsPlatform.WINDOWS:
      return [
        {
          tool: "PowerShell",
          command: POWERSHELL,
          args: [...POWERSHELL_FLAGS, "-ExecutionPolicy", "Bypass", "-File", script, rate]
        }
      ];
    case OsPlatform.MACOS:
      return [
        tool({
          command: "rec",
          args: ["-q", "-r", rate, ...SOX_RAW, "-"]
        }),
        tool({
          command: "ffmpeg",
          args: [
            "-loglevel",
            "error",
            "-f",
            "avfoundation",
            "-i",
            ":default",
            "-ac",
            "1",
            "-ar",
            rate,
            "-f",
            "s16le",
            "-"
          ]
        })
      ];
    case OsPlatform.LINUX:
      return [
        tool({
          command: "arecord",
          args: ["-q", "-t", "raw", "-f", "S16_LE", "-r", rate, "-c", "1"]
        }),
        tool({
          command: "parecord",
          args: ["--raw", "--format=s16le", `--rate=${rate}`, "--channels=1"]
        })
      ];
  }
}

/** The names to offer when none of the commands could start: `paplay, aplay, ffplay`. */
export function toolNames(commands: readonly ToolCommand[]) {
  return [...new Set(commands.map(({ tool: name }) => name))].join(", ");
}
