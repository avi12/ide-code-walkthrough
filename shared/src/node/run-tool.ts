import { execFile } from "node:child_process";

import { z } from "zod";

const MOST_OUTPUT_BYTES = 16 * 1024 * 1024;

/** A program that ran and failed; one that never started has the system's name for that in the number's place. */
const exitSchema = z.object({ code: z.int() });

/** Why a program did not do its work: in its own words, where it said any. */
export class ToolFailure extends Error {
  /** The number it ended with; undefined when it never started, or was ended from here. */
  readonly exitCode: number | undefined;

  constructor({ message, cause }: { message: string; cause: Error }) {
    super(message, { cause });
    this.name = "ToolFailure";
    this.exitCode = exitSchema.safeParse(cause).data?.code;
  }
}

/** One run of a program. */
interface ToolRun {
  readonly command: string;
  readonly args?: readonly string[];
  /** Given on stdin, where a secret shows on no command line. */
  readonly input?: string;
  /** What it is told beside the variables of this process. */
  readonly environment?: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
}

/** Runs a program to its end, off the caller's thread, and answers what it printed; rejects with a `ToolFailure`. */
export function runTool({ command, args = [], input = "", environment = {}, timeoutMs }: ToolRun) {
  return new Promise<string>((resolve, reject) => {
    const { stdin } = execFile(
      command,
      [...args],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          ...environment
        },
        maxBuffer: MOST_OUTPUT_BYTES,
        timeout: timeoutMs,
        windowsHide: true
      },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve(stdout);
          return;
        }

        reject(
          new ToolFailure({
            message: stderr.trim() || error.message,
            cause: error
          })
        );
      }
    );
    // One that is not there, or stops before it read this, is told of by its exit
    stdin?.on("error", () => {});
    stdin?.end(input);
  });
}
