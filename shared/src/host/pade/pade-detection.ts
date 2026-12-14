import operatingSystem from "node:os";

import { NodePlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import { bridgeDirectory, detectPadeSession, epochMillis } from "@/shared/src/node/index.ts";

import { nodePadeFiles } from "./node-pade-files.ts";
import { processViewOf, readProcessTable } from "./process-view.ts";

export const IS_WINDOWS = process.platform === NodePlatform.WINDOWS;

function nodeEnvironment() {
  return {
    variables: process.env,
    home: operatingSystem.homedir(),
    isWindows: IS_WINDOWS,
    now: () => epochMillis(Date.now())
  };
}

/** The folder of PADE's discovery files on this machine. */
export function padeBridgeDirectory() {
  return bridgeDirectory({
    files: nodePadeFiles,
    environment: nodeEnvironment()
  });
}

/** Detects, from the extension host's environment and ancestry, the PADE session this workspace was opened from. */
export async function detectPadeLink(projectRoot: string) {
  const table = await readProcessTable(IS_WINDOWS);
  return detectPadeSession({
    ports: {
      files: nodePadeFiles,
      processes: processViewOf({
        table,
        ownPid: process.pid
      }),
      environment: nodeEnvironment()
    },
    projectRoot
  });
}
