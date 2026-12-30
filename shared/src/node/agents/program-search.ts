// Where the programs of this machine are: PATH, and the usual install folders an IDE's own PATH may lack.
import { accessSync, constants, existsSync, readdirSync, statSync } from "node:fs";
import { stat } from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

import type { FileProbe, SearchEnvironment } from "./executable-locator.ts";
import { extraDirectories, findExecutable, packageRoots, pathFolders } from "./executable-locator.ts";
import { sharedSystemPath } from "./system-path.ts";

/** The folders directly in `root`; none when it is not there or may not be read. */
export function subdirectories(root: string) {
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

/** One name for every spelling of a folder: Windows ignores case, and PATH may end a folder with a slash or not. */
function folderKey(folder: string) {
  const resolved = path.resolve(folder);
  return IS_WINDOWS ? resolved.toLowerCase() : resolved;
}

function eachOnce(folders: readonly string[]) {
  const seen = new Set<string>();
  return folders.filter(folder => {
    const key = folderKey(folder);
    const isNew = !seen.has(key);
    seen.add(key);
    return isNew;
  });
}

/** What says whether a folder may hold a name. Case is ignored: whether the name counts is the file system's word. */
function listingOf(folder: string) {
  try {
    const names = new Set(readdirSync(folder).map(name => name.toLowerCase()));
    return (name: string) => names.has(name.toLowerCase());
  } catch {
    // A folder that is there but may not be listed can still hold the program
    const isThere = existsSync(folder);
    return () => isThere;
  }
}

/** Asks `read` once per folder. */
function oncePerFolder<Answer extends object>(read: (folder: string) => Answer) {
  const answers = new Map<string, Answer>();
  return (folder: string) => {
    const answer = answers.get(folder) ?? read(folder);
    answers.set(folder, answer);
    return answer;
  };
}

/** Lists each folder once and asks for a file only where its name is listed: most names are in none of the folders. */
function createProbe() {
  const listing = oncePerFolder(listingOf);
  return {
    isFile: file => listing(path.dirname(file))(path.basename(file)) && isProgram(file),
    children: oncePerFolder(subdirectories)
  } satisfies FileProbe;
}

/**
 * How long a drive or server may take to answer. A disk that slept is awake by then; a server that is gone holds up
 * whoever asks for some twenty seconds.
 */
const ANSWER_MS = 10_000;

/** The drives and servers of PATH that did not answer the last look, in which nothing is looked for until they do. */
let silentRoots: ReadonlySet<string> = new Set();

function rootOf(folder: string) {
  return folderKey(path.parse(path.resolve(folder)).root);
}

/** Asks the drives and servers other than the user's own, away from the thread that a look would hold up. */
async function findSilentRoots(folders: readonly string[]) {
  const own = rootOf(operatingSystem.homedir());
  const others = [...new Set(folders.map(rootOf))].filter(root => root !== own);
  const silent = await Promise.all(
    others.map(root => {
      // "Not there" is an answer too
      const answer = stat(root)
        .catch(() => undefined)
        .then(() => []);
      return Promise.race([answer, wait(ANSWER_MS, [root], { ref: false })]);
    })
  );
  return new Set<string>(silent.flat());
}

/** The folders programs are looked for in, as PATH, the registry and the usual install folders name them now. */
function everyFolder() {
  function variable(name: string) {
    return process.env[name];
  }
  const extra = extraDirectories({
    home: operatingSystem.homedir(),
    environmentVariable: variable,
    isWindows: IS_WINDOWS
  });
  const own = pathFolders({
    value: variable("PATH") ?? "",
    isWindows: IS_WINDOWS
  });
  return {
    isWindows: IS_WINDOWS,
    directories: eachOnce([...own, ...sharedSystemPath.folders(), ...extra]),
    packageRoots: packageRoots({
      environmentVariable: variable,
      isWindows: IS_WINDOWS
    })
  } satisfies SearchEnvironment;
}

function searchEnvironment() {
  const every = everyFolder();
  return {
    ...every,
    directories: every.directories.filter(folder => !silentRoots.has(rootOf(folder)))
  } satisfies SearchEnvironment;
}

/** The folders to look in once the PATH an installer may just have changed was read, less those that do not answer. */
export async function newestSearchEnvironment() {
  await sharedSystemPath.read();
  silentRoots = await findSilentRoots(everyFolder().directories);
  return searchEnvironment();
}

/**
 * Finds programs of this machine by name, in the folders as they are now. Each folder is read once, so make one for
 * each look, and one for all the names of it.
 */
export function createLocator({ environment = searchEnvironment() }: { environment?: SearchEnvironment } = {}) {
  const probe = createProbe();
  return (name: string) =>
    findExecutable({
      name,
      environment,
      probe
    });
}
