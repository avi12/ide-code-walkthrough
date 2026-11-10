// Builds the plugin against the WebStorm found on this machine and unpacks a
// built zip into a plugins folder. Ported from avi/winui-svelte
// scripts/editor/webstorm/plugin-build.ts and isolated-ide.ts
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

const PLUGIN_ROOT = path.resolve(import.meta.dirname, "../..");
const DISTRIBUTIONS = path.join(PLUGIN_ROOT, "build", "distributions");
const WINDOWS_TAR = path.join(process.env["SystemRoot"] ?? "", "System32", "tar.exe");

/** The folder the built plugin is unpacked into, in a plugins folder (Gradle's `rootProject.name`). */
export const PLUGIN_FOLDER_NAME = "ide-code-walkthrough";

/** Runs Gradle tasks of the plugin; true when they succeeded. */
function runGradle({ ideHome, tasks }: {
  ideHome: string;
  tasks: string[];
}) {
  const wrapper = path.join(PLUGIN_ROOT, "gradlew.bat");
  const built = spawnSync(
    "cmd.exe",
    [
      "/d",
      "/c",
      wrapper,
      ...tasks,
      "--console=plain",
      `-PideHome=${ideHome}`
    ],
    {
      cwd: PLUGIN_ROOT,
      encoding: "utf8",
      maxBuffer: Number.MAX_SAFE_INTEGER,
      windowsHide: true
    }
  );
  const isBuilt = built.status === 0;
  if (!isBuilt) {
    console.error(built.stdout, built.stderr);
  }

  return isBuilt;
}

/** Builds the plugin's zip from a clean distributions folder; true when the tasks succeeded. */
export function buildPlugin({ ideHome, tasks }: {
  ideHome: string;
  tasks: string[];
}) {
  rmSync(DISTRIBUTIONS, {
    recursive: true,
    force: true
  });
  return runGradle({
    ideHome,
    tasks
  });
}

/** The zip a build wrote, or undefined when there is none. */
export function builtZip() {
  const zip = existsSync(DISTRIBUTIONS) ? readdirSync(DISTRIBUTIONS).find(name => name.endsWith(".zip")) : undefined;
  return zip === undefined ? undefined : path.join(DISTRIBUTIONS, zip);
}

/** Replaces the plugin's folder in `pluginsFolder` with the zip's contents. */
export function installPlugin({ zipPath, folderName, pluginsFolder }: {
  zipPath: string;
  folderName: string;
  pluginsFolder: string;
}) {
  rmSync(path.join(pluginsFolder, folderName), {
    recursive: true,
    force: true
  });
  const unpacked = spawnSync(WINDOWS_TAR, ["-xf", zipPath, "-C", pluginsFolder]);
  const isUnpacked = unpacked.status === 0;
  if (!isUnpacked) {
    throw new Error(`could not unpack ${zipPath}: ${unpacked.stderr.toString()}`);
  }
}
