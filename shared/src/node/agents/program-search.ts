// Where the programs of this machine are: PATH, and the usual install folders an IDE's own PATH may lack.
import { accessSync, constants, readdirSync, statSync } from "node:fs";
import operatingSystem from "node:os";
import path from "node:path";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

import type { FileProbe, SearchEnvironment } from "./executable-locator.ts";
import { extraDirectories, findExecutable, packageRoots } from "./executable-locator.ts";

function subdirectories(root: string) {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => path.join(root, entry.name));
  } catch {
    return [] satisfies readonly string[];
  }
}

/** Whether `file` is a file; on POSIX it also has to be executable. */
export function isProgram(file: string) {
  try {
    const isFile = statSync(file).isFile();
    if (isFile && !IS_WINDOWS) {
      accessSync(file, constants.X_OK);
    }

    return isFile;
  } catch {
    return false;
  }
}

const PROBE: FileProbe = {
  isFile: isProgram,
  children: subdirectories
};

function searchEnvironment() {
  function variable(name: string) {
    return process.env[name];
  }
  const pathEntries = (variable("PATH") ?? "")
    .split(path.delimiter)
    .map(entry => entry.trim().replace(/^"|"$/g, ""))
    .filter(entry => entry.length > 0);
  const extra = extraDirectories({
    home: operatingSystem.homedir(),
    environmentVariable: variable,
    isWindows: IS_WINDOWS
  });
  return {
    isWindows: IS_WINDOWS,
    directories: [...new Set([...pathEntries, ...extra])],
    packageRoots: packageRoots({
      environmentVariable: variable,
      isWindows: IS_WINDOWS
    })
  } satisfies SearchEnvironment;
}

/** Finds programs of this machine by name, in the folders as they are now. */
export function createLocator() {
  const environment = searchEnvironment();
  return (name: string) =>
    findExecutable({
      name,
      environment,
      probe: PROBE
    });
}
