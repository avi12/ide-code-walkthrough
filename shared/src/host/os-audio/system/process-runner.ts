import { spawn } from "node:child_process";

import type { ToolCommand } from "./commands.ts";

/** What a process says when it ends: its exit code (null when a signal ended it) and what it wrote to stderr. */
export interface ProcessExit {
  readonly code: number | null;
  readonly stderr: string;
}

/** A started tool. */
export interface RunningProcess {
  write(bytes: Uint8Array): void;
  onStdout(listener: (bytes: Uint8Array) => void): void;
  onExit(listener: (exit: ProcessExit) => void): void;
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
      readonly tool: string;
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
  start({ tool, command, args }) {
    return new Promise<StartOutcome>(resolve => {
      const child = spawn(command, [...args], {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true
      });
      const exitListeners: ((exit: ProcessExit) => void)[] = [];
      let stderr = "";
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });
      child.stdin.on("error", () => undefined);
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
      child.once("close", code => {
        for (const listener of exitListeners) {
          listener({
            code,
            stderr
          });
        }
      });
      child.once("spawn", () => {
        resolve({
          kind: StartOutcomeKind.STARTED,
          tool,
          process: {
            write: bytes => child.stdin.write(bytes),
            onStdout: listener => child.stdout.on("data", (chunk: Buffer) => listener(chunk)),
            onExit: listener => exitListeners.push(listener),
            kill: () => child.kill()
          }
        });
      });
    });
  }
};
