import os from "node:os";

import { epochMillis, PadeDetector } from "@ide-code-walkthrough/shared/node";
import type { PadeLink } from "@ide-code-walkthrough/shared/node";

import { nodePadeFiles } from "./node-pade-files.ts";
import { processViewOf, readProcessTable } from "./process-view.ts";

export const isWindows = process.platform === "win32";

/** Detects, from the extension host's environment and ancestry, the PADE session this workspace was opened from. */
export const detectPadeLink = async (projectRoot: string): Promise<PadeLink | undefined> => {
  const table = await readProcessTable(isWindows);
  const detector = new PadeDetector(nodePadeFiles, processViewOf(table, process.pid), {
    variables: process.env,
    home: os.homedir(),
    isWindows,
    now: () => epochMillis(Date.now())
  });
  return detector.detect(projectRoot);
};
