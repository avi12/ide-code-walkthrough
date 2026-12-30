// VS Code's own state storage, only ever read, and only the keys the model picker is built from.
import path from "node:path";

import { CHAT_PICKER_KEYS, optionalTextSchema } from "@ide-code-walkthrough/shared";
import type * as vscode from "vscode";

const DATABASE = "state.vscdb";

function savedValues(file: string) {
  const sqlite = process.getBuiltinModule("node:sqlite");
  const database = new sqlite.DatabaseSync(file, { readOnly: true });
  try {
    const query = database.prepare("SELECT value FROM ItemTable WHERE key = ?");
    return new Map<string, string>(
      Object.values(CHAT_PICKER_KEYS).flatMap(key => {
        const value = optionalTextSchema.parse(query.get(key)?.["value"]);
        return value !== undefined ? [[key, value] as const] : [];
      })
    );
  } finally {
    database.close();
  }
}

/**
 * The picker's values as VS Code last saved them; none where they cannot be read, which leaves every model shown.
 * The database sits beside every extension's global storage folder.
 */
export function readPickerStorage(globalStorage: vscode.Uri) {
  try {
    return savedValues(path.join(globalStorage.fsPath, "..", DATABASE));
  } catch (error) {
    console.warn("Could not read what VS Code's model picker shows:", error);
    return new Map<string, string>();
  }
}
