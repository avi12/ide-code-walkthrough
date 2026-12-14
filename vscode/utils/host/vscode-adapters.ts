import type { ProjectPath } from "@ide-code-walkthrough/shared";
import type { DirectoryEntry, ProjectFiles } from "@ide-code-walkthrough/shared/host/tools";
import { CONFIG_SECTION } from "@ide-code-walkthrough/shared/settings";
import type { ConfigKey, ConfigReader, ConfigWriter } from "@ide-code-walkthrough/shared/settings";
import * as vscode from "vscode";

/** Reads this extension's settings from VS Code. */
export function workspaceConfigReader() {
  return {
    get: (key: ConfigKey) => vscode.workspace.getConfiguration(CONFIG_SECTION).get<unknown>(key)
  } satisfies ConfigReader;
}

/** Writes this extension's settings to the user's global settings. */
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

/** A project file's lines through the editor's own document (so unsaved edits count); undefined when it cannot be opened. */
export function workspaceLineReader(root: vscode.Uri | undefined) {
  return async (file: ProjectPath) => {
    if (root === undefined) {
      return undefined;
    }

    try {
      const document = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(root, file));
      return Array.from({ length: document.lineCount }, (_, line) => document.lineAt(line).text);
    } catch {
      return undefined;
    }
  };
}
