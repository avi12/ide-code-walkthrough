import operatingSystem from "node:os";

import { epochMillis, PadeDetector } from "@ide-code-walkthrough/shared/node";

import { nodePadeFiles } from "./node-pade-files.ts";
import { processViewOf, readProcessTable } from "./process-view.ts";

export const IS_WINDOWS = process.platform === "win32";

/** Detects, from the extension host's environment and ancestry, the PADE session this workspace was opened from. */
export async function detectPadeLink(projectRoot: string) {
  const table = await readProcessTable(IS_WINDOWS);
  const detector = new PadeDetector(
    nodePadeFiles,
    processViewOf({
      table,
      ownPid: process.pid
    }),
    {
      variables: process.env,
      home: operatingSystem.homedir(),
      isWindows: IS_WINDOWS,
      now: () => epochMillis(Date.now())
    }
  );
  return detector.detect(projectRoot);
}
