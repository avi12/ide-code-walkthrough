import { createHash } from "node:crypto";
import { posix } from "node:path";

import { contentHash } from "@ide-code-walkthrough/shared";
import type { AbsolutePath, FileChanges, FileHasher, ReferenceFinder } from "@ide-code-walkthrough/shared/reliance";
import { absolutePath, mapLimit, MAX_HASHED_FILE_BYTES } from "@ide-code-walkthrough/shared/reliance";
import * as vscode from "vscode";

import { FILE_SCHEME, VsCodeCommand } from "@/vscode/utils/ids.ts";

const MAX_QUERIES = 200;
const QUERY_CONCURRENCY = 8;
const TOKEN = /[A-Za-z_$][\w$]*|(?<=["'`])[^"'`\n]{2,200}(?=["'`])/g;
const GLOB_SPECIAL = /[*?[\]{}!]/;

function uriOf(file: AbsolutePath) {
  return vscode.Uri.file(file);
}

/** Where each distinct identifier or quoted specifier of `text` first appears, in file order (imports come first). */
function queryPositions(document: vscode.TextDocument) {
  const text = document.getText();
  const seen = new Set<string>();
  const positions: vscode.Position[] = [];
  for (const match of text.matchAll(TOKEN)) {
    if (positions.length >= MAX_QUERIES) {
      break;
    }

    if (!seen.has(match[0])) {
      seen.add(match[0]);
      positions.push(document.positionAt(match.index));
    }
  }
  return positions;
}

function locationUri(result: vscode.Location | vscode.LocationLink) {
  return "targetUri" in result ? result.targetUri : result.uri;
}

/** The files a file refers to, found by asking the language server for the definition of each distinct token. */
export function languageServerReferences() {
  return {
    async referencedFiles(file) {
      const uri = uriOf(file);
      let document: vscode.TextDocument;
      try {
        document = await vscode.workspace.openTextDocument(uri);
      } catch {
        return [];
      }

      const found = new Set<AbsolutePath>();
      await mapLimit({
        items: queryPositions(document),
        limit: QUERY_CONCURRENCY,
        async run(position) {
          try {
            const results = await vscode.commands.executeCommand<(vscode.Location | vscode.LocationLink)[] | undefined>(
              VsCodeCommand.EXECUTE_DEFINITION_PROVIDER,
              uri,
              position
            );
            for (const result of results ?? []) {
              const target = locationUri(result);
              if (target.scheme === FILE_SCHEME) {
                found.add(absolutePath(target.fsPath));
              }
            }
          } catch {
            // A provider that throws has nothing to say about this token.
          }
        }
      });
      found.delete(file);
      return [...found];
    }
  } satisfies ReferenceFinder;
}

/** SHA-256 of the file's bytes through `workspace.fs`; files over 1 MB are not tracked. */
export function workspaceFileHasher() {
  return {
    async hash(file) {
      const uri = uriOf(file);
      try {
        const stat = await vscode.workspace.fs.stat(uri);
        if (stat.size > MAX_HASHED_FILE_BYTES) {
          return undefined;
        }

        const bytes = await vscode.workspace.fs.readFile(uri);
        return contentHash(createHash("sha256").update(bytes).digest("hex"));
      } catch {
        return undefined;
      }
    },
    async modifiedAt(file) {
      try {
        return (await vscode.workspace.fs.stat(uriOf(file))).mtime;
      } catch {
        return undefined;
      }
    }
  } satisfies FileHasher;
}

/** File system watchers (one per folder) plus saves of open documents. */
export function workspaceFileChanges() {
  return {
    watch({ files, onChange }) {
      const wanted = new Set<string>(files);
      const watchable = [...files].filter(file => !GLOB_SPECIAL.test(posix.basename(file)));
      const byFolder = Map.groupBy(watchable, file => posix.dirname(file));
      const watchers = [...byFolder].flatMap(([folder, paths]) => {
        const names = paths.map(path => posix.basename(path));
        const pattern = new vscode.RelativePattern(
          vscode.Uri.file(folder),
          names.length === 1 ? names.join("") : `{${names.join(",")}}`
        );
        const watcher = vscode.workspace.createFileSystemWatcher(pattern);
        function notify(uri: vscode.Uri) {
          onChange(absolutePath(uri.fsPath));
        }
        return [watcher, watcher.onDidChange(notify), watcher.onDidCreate(notify), watcher.onDidDelete(notify)];
      });
      const saves = vscode.workspace.onDidSaveTextDocument(document => {
        const file = absolutePath(document.uri.fsPath);
        if (wanted.has(file)) {
          onChange(file);
        }
      });
      const disposables: readonly vscode.Disposable[] = [...watchers, saves];
      return {
        dispose() {
          for (const disposable of disposables) {
            disposable.dispose();
          }
        }
      };
    }
  } satisfies FileChanges;
}
