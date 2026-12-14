// Runs the `speech-to-text` binary (`shared/speech`) as a long-lived child process, off the host's thread.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

const COPY_FOLDER = path.join(tmpdir(), "ide-code-walkthrough");
const HASH_LENGTH = 16;
const EXECUTABLE_MODE = 0o755;
const MODEL_DIR_FLAG = "--model-dir";

/** The file name of the binary on a platform: Cargo names it `speech-to-text`, with `.exe` on Windows. */
export function speechFileName(platform: NodeJS.Platform) {
  return (platform === NodePlatform.WINDOWS ? "speech-to-text.exe" : "speech-to-text") satisfies string;
}

/** A running binary, seen as lines: what the client needs of a child process, so a test can fake it. */
export interface SpeechProcess {
  /** Writes one line to its stdin. */
  writeLine(line: string): void;
  /** Ends its stdin, which ends it. */
  close(): void;
  onLine(listener: (line: string) => void): void;
  /** Hears it end, or fail to start; `reason` is for a log. */
  onExit(listener: (reason: string) => void): void;
}

export type SpawnSpeech = (call: { binary: string; modelFolder: string }) => SpeechProcess;

/**
 * A copy named by its contents is what runs: Windows locks a running executable, and a rebuild must replace the
 * shipped one while a host still runs the old.
 */
function runnableCopy(binary: string) {
  const hash = createHash("sha256").update(readFileSync(binary)).digest("hex").slice(0, HASH_LENGTH);
  const { name, ext } = path.parse(binary);
  const copy = path.join(COPY_FOLDER, `${name}-${hash}${ext}`);
  if (!existsSync(copy)) {
    mkdirSync(COPY_FOLDER, { recursive: true });
    copyFileSync(binary, copy);

    if (process.platform !== NodePlatform.WINDOWS) {
      chmodSync(copy, EXECUTABLE_MODE);
    }
  }

  return copy;
}

/** Starts the binary with the model's folder; throws when the binary cannot be copied. */
export function spawnSpeechProcess({ binary, modelFolder }: Parameters<SpawnSpeech>[0]) {
  const child = spawn(runnableCopy(binary), [MODEL_DIR_FLAG, modelFolder], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });
  const errors: string[] = [];
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => errors.push(chunk));
  child.stdin.on("error", () => undefined);
  const lines = createInterface({ input: child.stdout });
  return {
    writeLine(line) {
      if (child.stdin.writable) {
        child.stdin.write(`${line}\n`);
      }
    },
    close() {
      child.stdin.end();
    },
    onLine(listener) {
      lines.on("line", listener);
    },
    onExit(listener) {
      child.on("error", error => listener(error.message));
      child.on("exit", code =>
        listener(errors.join("").trim() || `the speech engine exited with code ${code ?? "none"}`)
      );
    }
  } satisfies SpeechProcess;
}
