// The PATH an installer changed after the IDE started. A program keeps the PATH it was started with, so a tool installed
// since is in a folder its search never looks in; Windows keeps the newest PATH in the registry, which is read here.
// Elsewhere shell profiles set PATH, which only a shell can read: the usual install folders stand in for it there.
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";

import { IS_WINDOWS } from "@/shared/src/host/os-audio/system/platform.ts";

import { pathFolders } from "./executable-locator.ts";
import { windowsTool } from "./windows-tool.ts";

/** Where Windows keeps the PATH of the machine, and that of the user. */
const ENVIRONMENT_KEYS = [
  String.raw`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment`,
  String.raw`HKCU\Environment`
] as const;

const UTF8_CODE_PAGE = 65_001;

/** A registry that does not answer must not hold up the look for agents. */
const QUERY_TIMEOUT_MS = 5000;

/** A line of `reg query`: a name, its type and its text. */
const VALUE = /^ {4}(?<name>.+?) {4}REG_(?:EXPAND_)?SZ {4}(?<text>.*\S)/gm;

/** A variable in such a text, by a name that is safe to ask for on a command line. */
const VARIABLE = /%([\w().-]+)%/g;

/** What answers a variable such as `LOCALAPPDATA`. */
type Variable = (name: string) => string | undefined;

function valuesOf(output: string) {
  return [...output.matchAll(VALUE)].map(({ groups }) => ({
    name: groups?.["name"]?.toLowerCase() ?? "",
    text: groups?.["text"] ?? ""
  }));
}

function fill({ text, variable }: { text: string; variable: Variable }) {
  return text.replace(VARIABLE, (written: string, name: string) => variable(name) ?? written);
}

/** What `reg query` prints for the values of these names in both keys, a key's own in the order of the names. */
async function queryRegistry(names: readonly string[]) {
  const registry = windowsTool("reg.exe");
  const steps = [
    // Otherwise a folder with letters outside the console's old code page is printed with question marks
    `"${windowsTool("chcp.com")}" ${UTF8_CODE_PAGE}>nul`,
    // By name, as listing all of them takes seconds
    ...names.flatMap(name => ENVIRONMENT_KEYS.map(key => `"${registry}" query "${key}" /v "${name}"`)),
    "exit 0"
  ];
  const { stdout } = await promisify(execFile)(windowsTool("cmd.exe"), ["/d", "/s", "/c", `"${steps.join(" & ")}"`], {
    timeout: QUERY_TIMEOUT_MS,
    windowsHide: true,
    windowsVerbatimArguments: true
  });
  return stdout;
}

/**
 * The folders of the PATH a program started now would get, as last read; none until `read` was called.
 *
 * @param options - `query` prints the registry's values of some names: nothing where the system has no registry.
 *   `variable` answers a variable of this program.
 * @returns The folders, and what reads them anew.
 */
export function createSystemPath({
  query = IS_WINDOWS ? queryRegistry : () => Promise.resolve(""),
  variable = name => process.env[name]
}: {
  query?: (names: readonly string[]) => Promise<string>;
  variable?: Variable;
} = {}) {
  let folders: readonly string[] = [];

  /** The variables this program was started without: an installer may write PATH with one of its own, as nvm's does. */
  async function readAdded(texts: readonly string[]) {
    const named = texts.flatMap(text => [...text.matchAll(VARIABLE)].map(([, name = ""]) => name));
    const missing = [...new Set(named)].filter(name => variable(name) === undefined);
    const values = missing.length === 0 ? [] : valuesOf(await query(missing));
    return new Map(
      values.map(({ name, text }) => [
        name,
        fill({
          text,
          variable
        })
      ])
    );
  }

  return {
    folders: () => folders,
    async read() {
      try {
        const texts = valuesOf(await query(["Path"])).map(({ text }) => text);
        const added = await readAdded(texts);
        folders = texts
          .flatMap(text =>
            pathFolders({
              value: fill({
                text,
                variable: name => variable(name) ?? added.get(name.toLowerCase())
              }),
              isWindows: true
            })
          )
          // One that starts with a variable nobody knows would be looked for in the folder this program runs in
          .filter(folder => path.win32.isAbsolute(folder));
      } catch {
        // What was read last still holds: with fewer folders, the tools in the others would seem removed
      }
    }
  };
}

/** The one every search of this process adds to its own PATH. */
export const sharedSystemPath = createSystemPath();
