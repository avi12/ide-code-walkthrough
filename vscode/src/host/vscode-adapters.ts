import * as vscode from "vscode";

import { CONFIG_SECTION } from "@/vscode/src/settings/settings-model.ts";
import type { ConfigKey, ConfigReader, ConfigWriter } from "@/vscode/src/settings/settings-model.ts";
import type { DirectoryEntry, ProjectFiles } from "@/vscode/src/tools/project-tools.ts";

export function workspaceConfigReader() {
  return {
    get: (key: ConfigKey) => vscode.workspace.getConfiguration(CONFIG_SECTION).get<unknown>(key)
  } satisfies ConfigReader;
}

export function workspaceConfigWriter() {
  return {
    async update(key, value) {
      await vscode.workspace.getConfiguration(CONFIG_SECTION).update(key, value, vscode.ConfigurationTarget.Global);
    }
  } satisfies ConfigWriter;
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
