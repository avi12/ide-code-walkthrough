import type { DirectoryEntry, ProjectFiles } from "@ide-code-walkthrough/shared/host/tools";
import { CONFIG_SECTION } from "@ide-code-walkthrough/shared/settings";
import type { ConfigKey, ConfigReader, ConfigWriter } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

import { type ContextKey, VsCodeCommand } from "@/vscode/utils/ids.ts";

/** This extension's settings, read from VS Code and written to the user's global settings. */
export const workspaceConfig = {
  reader: {
    get: (key: ConfigKey) => vscode.workspace.getConfiguration(CONFIG_SECTION).get<unknown>(key)
  } satisfies ConfigReader,
  writer: {
    async update(key, value) {
      await vscode.workspace.getConfiguration(CONFIG_SECTION).update(key, value, vscode.ConfigurationTarget.Global);
    }
  } satisfies ConfigWriter
};

/** Shows a warning, with nothing to answer. */
export function warn(message: string) {
  void vscode.window.showWarningMessage(message);
}

/** Sets the context keys that the manifest's `when` clauses read. */
export function setContext(values: Partial<Record<ContextKey, boolean>>) {
  for (const [key, isOn] of Object.entries(values)) {
    void vscode.commands.executeCommand(VsCodeCommand.SET_CONTEXT, key, isOn);
  }
}

function isSymbolicLink(type: vscode.FileType) {
  return (type & vscode.FileType.SymbolicLink) !== 0;
}

/** The workspace folder's files through `workspace.fs`, so remote and virtual workspaces work; links are not followed. */
export function workspaceProjectFiles(root: vscode.Uri) {
  return {
    async list(path) {
      try {
        const entries = await vscode.workspace.fs.readDirectory(path === "" ? root : vscode.Uri.joinPath(root, path));
        return entries
          .filter(([, type]) => !isSymbolicLink(type))
          .map(
            ([name, type]) =>
              ({
                name,
                isDirectory: (type & vscode.FileType.Directory) !== 0
              }) satisfies DirectoryEntry
          );
      } catch {
        return undefined;
      }
    },
    async read(path) {
      const uri = vscode.Uri.joinPath(root, path);
      try {
        const stat = await vscode.workspace.fs.stat(uri);
        const isPlainFile = (stat.type & vscode.FileType.File) !== 0 && !isSymbolicLink(stat.type);
        return isPlainFile ? await vscode.workspace.fs.readFile(uri) : undefined;
      } catch {
        return undefined;
      }
    }
  } satisfies ProjectFiles;
}
