import type { KeyValueStore } from "@ide-code-walkthrough/shared/host/recents";

/** The part of the IDE's per-project storage the recents use. */
export interface StringStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function parsed(text: string | null) {
  if (text === null) {
    return undefined;
  }

  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

/** A key-value store of JSON values over string storage, the shape VS Code's `Memento` gives the recents. */
export function memento(storage: StringStorage) {
  return {
    get: key => parsed(storage.getItem(key)),
    update(key, value) {
      storage.setItem(key, JSON.stringify(value));
      return Promise.resolve();
    }
  } satisfies KeyValueStore;
}
