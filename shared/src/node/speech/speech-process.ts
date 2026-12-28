// Runs the `speech-to-text` binary (`shared/speech`) as a long-lived child process, off the host's thread.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { nativeCopy } from "@/shared/src/node/native-copy.ts";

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

/** Starts the binary with the model's folder; throws when the binary cannot be copied. */
export function spawnSpeechProcess({ binary, modelFolder }: Parameters<SpawnSpeech>[0]) {
  const child = spawn(nativeCopy(binary), [MODEL_DIR_FLAG, modelFolder], {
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
