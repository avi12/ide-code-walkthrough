import { spawn } from "node:child_process";
import { chmod } from "node:fs/promises";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";

const RENDER_TIMEOUT_MS = 15_000;
const MOST_OUTPUT_BYTES = 16 * 1024 * 1024;
const EXECUTABLE_MODE = 0o755;
const FAILED_EXIT = 1;

/** The file name of the renderer binary on a platform: Cargo names it `mermaid-svg`, with `.exe` on Windows. */
export function rendererFileName(platform: NodeJS.Platform) {
  return (platform === NodePlatform.WINDOWS ? "mermaid-svg.exe" : "mermaid-svg") satisfies string;
}

/** Sends one request to the renderer and resolves with the SVG it wrote; rejects with what it said when it failed. */
export type RunRenderer = (call: { binary: string; request: string }) => Promise<string>;

async function makeExecutable(binary: string) {
  if (process.platform === NodePlatform.WINDOWS) {
    return;
  }

  // A plugin's or extension's archive does not always keep the executable bit
  await chmod(binary, EXECUTABLE_MODE).catch(() => undefined);
}

/** Runs the binary as a child process, off the caller's thread: the request on its stdin, the picture on its stdout. */
export async function runRendererProcess({ binary, request }: Parameters<RunRenderer>[0]) {
  await makeExecutable(binary);
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(binary, [], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      timeout: RENDER_TIMEOUT_MS
    });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let outputBytes = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;

      if (outputBytes > MOST_OUTPUT_BYTES) {
        child.kill();
        return;
      }

      output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => errors.push(chunk));
    child.on("error", reject);
    child.on("close", code => {
      if (code === 0) {
        resolve(Buffer.concat(output).toString("utf8"));
        return;
      }

      const message = Buffer.concat(errors).toString("utf8").trim();
      reject(new Error(message || `the renderer exited with code ${code ?? FAILED_EXIT}`));
    });
    child.stdin.on("error", reject);
    child.stdin.end(request);
  });
}
