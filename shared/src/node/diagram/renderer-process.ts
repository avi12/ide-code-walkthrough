import { chmod } from "node:fs/promises";

import { IS_WINDOWS, NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { runTool } from "@/shared/src/node/run-tool.ts";

const RENDER_TIMEOUT_MS = 15_000;
const EXECUTABLE_MODE = 0o755;

/** The file name of the renderer binary on a platform: Cargo names it `mermaid-svg`, with `.exe` on Windows. */
export function rendererFileName(platform: NodeJS.Platform) {
  return (platform === NodePlatform.WINDOWS ? "mermaid-svg.exe" : "mermaid-svg") satisfies string;
}

/** Sends one request to the renderer and resolves with the SVG it wrote; rejects with what it said when it failed. */
export type RunRenderer = (call: { binary: string; request: string }) => Promise<string>;

async function makeExecutable(binary: string) {
  if (IS_WINDOWS) {
    return;
  }

  // A plugin's or extension's archive does not always keep the executable bit
  await chmod(binary, EXECUTABLE_MODE).catch(() => undefined);
}

/** Runs the binary as a child process, off the caller's thread: the request on its stdin, the picture on its stdout. */
export async function runRendererProcess({ binary, request }: Parameters<RunRenderer>[0]) {
  await makeExecutable(binary);
  return runTool({
    command: binary,
    input: request,
    timeoutMs: RENDER_TIMEOUT_MS
  });
}
