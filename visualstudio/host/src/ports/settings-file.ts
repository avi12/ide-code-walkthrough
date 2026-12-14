import { mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import type { FSWatcher } from "node:fs";
import { basename, dirname } from "node:path";

import type { ConfigKey, ConfigReader, ConfigWriter } from "@ide-code-walkthrough/shared/settings";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import { withEntry } from "@/visualstudio/host/src/ports/json-entries.ts";
import type { Log } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

const INDENT = 2;

function readObject(path: string) {
  try {
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The settings, as VS Code's `codeWalkthrough.*` keys without the prefix, in one JSON file. A file that is missing
 * reads as empty; one that does not parse keeps the last good values. Edits from outside call `onChange`.
 */
export function createSettingsFile({ path, log }: { path: string; log: Log }) {
  let values: JsonObject = readObject(path) ?? {};
  let watcher: FSWatcher | undefined;

  /** True when the values on disk differ from the ones held. */
  function reload() {
    const read = readObject(path);
    if (read === undefined) {
      return false;
    }

    const isChanged = JSON.stringify(read) !== JSON.stringify(values);
    values = read;
    return isChanged;
  }

  function write({ key, value }: { key: ConfigKey; value: unknown }) {
    values = withEntry({
      values: readObject(path) ?? values,
      key,
      value
    });
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(values, null, INDENT) + "\n");
  }

  return {
    reader: {
      get: (key: ConfigKey) => values[key]
    } satisfies ConfigReader,
    writer: {
      update(key, value) {
        write({
          key,
          value
        });
        return Promise.resolve();
      }
    } satisfies ConfigWriter,
    /** Watches the file's folder, so a file created or replaced later is seen too. */
    watch(onChange: () => void) {
      watcher?.close();
      const folder = dirname(path);
      const name = basename(path);
      try {
        mkdirSync(folder, { recursive: true });
        watcher = watch(folder, (_event, changed) => {
          if (changed !== null && changed !== name) {
            return;
          }

          if (reload()) {
            onChange();
          }
        });
      } catch (error) {
        log(`Can't watch the settings file: ${String(error)}`);
      }
    },
    /** Stops watching the file. */
    dispose() {
      watcher?.close();
      watcher = undefined;
    }
  };
}

/** The settings file of the host; see `createSettingsFile`. */
export type SettingsFile = ReturnType<typeof createSettingsFile>;
