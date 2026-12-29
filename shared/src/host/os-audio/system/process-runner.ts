import { spawn } from "node:child_process";

import type { ToolCommand } from "./commands.ts";

/** A started tool. */
export interface RunningProcess {
  /** Hears it end; `isFailure` when it says it could not do its work. */
  onExit(listener: (exit: { isFailure: boolean }) => void): void;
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

/** Starts the first command that can be; otherwise says why one could not, or `missing` when no program exists. */
export async function startFirst({ runner, commands }: { runner: ProcessRunner; commands: readonly ToolCommand[] }) {
  let failure: Exclude<StartOutcome, { kind: typeof StartOutcomeKind.STARTED }> = { kind: StartOutcomeKind.MISSING };
  for (const command of commands) {
    const outcome = await runner.start(command);
    if (outcome.kind === StartOutcomeKind.STARTED) {
      return {
        ...outcome,
        command
      };
    }

    if (outcome.kind === StartOutcomeKind.FAILED) {
      failure = outcome;
    }
  }

  return failure;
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
            onExit(listener) {
              // No code: it was stopped
              child.once("close", (code: number | null) => listener({ isFailure: code !== null && code !== 0 }));
            },
            kill: () => child.kill()
          }
        });
      });
    });
  }
};
