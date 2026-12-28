import { spawn } from "node:child_process";

import type { ToolCommand } from "./commands.ts";

/** A started tool. */
export interface RunningProcess {
  onExit(listener: () => void): void;
  kill(): void;
}

/** The error code of a command that is not installed. */
const NOT_FOUND_CODE = "ENOENT";

export const StartOutcomeKind = {
  STARTED: "started",
  MISSING: "missing",
  FAILED: "failed"
} as const;

export type StartOutcome =
  | {
      readonly kind: typeof StartOutcomeKind.STARTED;
      readonly process: RunningProcess;
    }
  | { readonly kind: typeof StartOutcomeKind.MISSING }
  | {
      readonly kind: typeof StartOutcomeKind.FAILED;
      readonly reason: string;
    };

/** The one seam to the operating system's processes. */
export interface ProcessRunner {
  start(command: ToolCommand): Promise<StartOutcome>;
}

/** Starts the first command whose program exists; `missing` when none does. */
export async function startFirst({ runner, commands }: { runner: ProcessRunner; commands: readonly ToolCommand[] }) {
  for (const command of commands) {
    const outcome = await runner.start(command);
    if (outcome.kind !== StartOutcomeKind.MISSING) {
      return outcome;
    }
  }

  return { kind: StartOutcomeKind.MISSING } satisfies StartOutcome;
}

/** Real processes through `child_process`; a program that is not on the PATH answers `missing`. */
export const nodeProcessRunner: ProcessRunner = {
  start({ command, args }) {
    return new Promise<StartOutcome>(resolve => {
      const child = spawn(command, [...args], {
        stdio: "ignore",
        windowsHide: true
      });
      child.once("error", (error: NodeJS.ErrnoException) => {
        resolve(
          error.code === NOT_FOUND_CODE
            ? { kind: StartOutcomeKind.MISSING }
            : {
                kind: StartOutcomeKind.FAILED,
                reason: error.message
              }
        );
      });
      child.once("spawn", () => {
        resolve({
          kind: StartOutcomeKind.STARTED,
          process: {
            onExit: listener => child.once("close", listener),
            kill: () => child.kill()
          }
        });
      });
    });
  }
};
