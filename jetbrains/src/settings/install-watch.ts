// Tells the Settings page when an agent's command line tool is installed while it is open: one watch per folder of
// PATH, where an installer puts the program, so a "Not found" row turns "Installed" without reopening the page.
import { existsSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import path from "node:path";

/** How long a burst of writes (an installer writes several files) is waited out before the agents are read again. */
const SETTLE_MS = 500;
/** What a program's file name ends in on Windows, which its command leaves out. */
const PROGRAM_EXTENSION = /\.(?:exe|cmd|bat|ps1)$/iu;

/** The folders of PATH that exist, each once. */
function pathFolders(environment: NodeJS.ProcessEnv) {
  const name = Object.keys(environment).find(key => key.toUpperCase() === "PATH") ?? "PATH";
  const folders = (environment[name] ?? "").split(path.delimiter).filter(folder => folder !== "");
  return [...new Set(folders.map(folder => path.resolve(folder)))].filter(folder => existsSync(folder));
}

/**
 * Calls `onInstalled` once one of `commands` appears in a folder of PATH; nothing is watched when there are none.
 *
 * @param options - The commands of the agents not found, the environment whose PATH is watched, and what runs.
 * @returns What stops watching.
 * @example
 *   const stop = watchInstalls({ commands: ["gemini"], environment: process.env, onInstalled: reload });
 *   stop();
 */
export function watchInstalls({
  commands,
  environment,
  onInstalled
}: {
  commands: readonly string[];
  environment: NodeJS.ProcessEnv;
  onInstalled: () => void;
}) {
  const wanted = new Set(commands.map(command => command.toLowerCase()));
  const watchers: FSWatcher[] = [];
  let settling: NodeJS.Timeout | undefined;

  function settle() {
    clearTimeout(settling);
    settling = setTimeout(onInstalled, SETTLE_MS);
  }

  if (wanted.size > 0) {
    for (const folder of pathFolders(environment)) {
      try {
        watchers.push(
          watch(folder, (_, file) => {
            const command = file?.replace(PROGRAM_EXTENSION, "").toLowerCase();
            if (command !== undefined && wanted.has(command)) {
              settle();
            }
          })
        );
      } catch {
        // A folder this user cannot read has nothing an installer of theirs writes
      }
    }
  }

  return () => {
    clearTimeout(settling);
    for (const watcher of watchers) {
      watcher.close();
    }
  };
}
