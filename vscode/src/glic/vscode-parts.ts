import type { ProjectPath } from "@ide-code-walkthrough/shared";
import * as vscode from "vscode";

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

/** The pairing page opens in the default browser, which must be the Chrome that has the extension. */
export function openInDefaultBrowser(url: string) {
  return vscode.env.openExternal(vscode.Uri.parse(url));
}
