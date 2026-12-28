import type { KeyValueStore } from "@ide-code-walkthrough/shared/host/recents";

import { parseJson } from "@/shared/src/agent/tools/json.ts";

/** The part of the IDE's per-project storage the recents use. */
export interface StringStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** A key-value store of JSON values over string storage, the shape VS Code's `Memento` gives the recents. */
export function memento(storage: StringStorage) {
  return {
    get: key => parseJson(storage.getItem(key) ?? ""),
    update(key, value) {
      storage.setItem(key, JSON.stringify(value));
      return Promise.resolve();
    }
  } satisfies KeyValueStore;
}
