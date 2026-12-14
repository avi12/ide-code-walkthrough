import { spawn } from "node:child_process";
import { watch } from "node:fs";
import path from "node:path";

import { noticeRestartInputs } from "intellij-svelte/pages";

import { repositoryPath } from "@/jetbrains/scripts/aliases.ts";
import { ASSET_SOURCES } from "@/jetbrains/scripts/web-assets.ts";

const SETTLE_MS = 200;
/** The scripts `dev` has already loaded, which it cannot load again. */
const DEV_SCRIPTS = ["dev", "aliases", "watch-inputs", "build-web"];

/**
 * Writes the web assets again, in a new process so edited modules are read anew, when one of their sources changes,
 * and says one line when a dev script does. The plugin's `dev` applies the written files to the running IDE.
 */
export function watchInputs() {
  let timer: NodeJS.Timeout | undefined;
  function writeAssets() {
    const writer = spawn(process.execPath, [repositoryPath("jetbrains/scripts/web-assets.ts")], { stdio: "inherit" });
    writer.on("exit", code => {
      console.log(code === 0 ? "Web assets written" : "Web assets not written; the previous ones stay");
    });
  }

  // By folder: an editor that replaces a file would end a watch of the file itself
  const watchers = ASSET_SOURCES.map(source =>
    watch(path.dirname(source), (_event, name) => {
      if (name !== path.basename(source)) {
        return;
      }

      clearTimeout(timer);
      timer = setTimeout(writeAssets, SETTLE_MS);
    })
  );
  const notices = noticeRestartInputs({
    inputs: DEV_SCRIPTS.map(name => ({
      path: repositoryPath(`jetbrains/scripts/${name}.ts`),
      advice: "stop `dev` and start it again to apply it"
    }))
  });
  return {
    stop() {
      clearTimeout(timer);
      notices.stop();
      for (const watcher of watchers) {
        watcher.close();
      }
    }
  };
}
