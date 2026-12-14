import { absolutePath, type FileChanges, type ReferenceFinder } from "@ide-code-walkthrough/shared/reliance";

/** The part of the IDE's workspace calls the reliance logic uses. */
export interface WorkspaceCalls {
  resolveReferences(path: string): Promise<string[]>;
  /** Calls `onChange` when the file at `path` changes on disk; returns what stops it. */
  watchFile(file: { path: string; onChange: () => void }): () => void;
}

/** The files a file refers to, as the IDE's own code insight resolves them. */
export function ideReferences(workspace: WorkspaceCalls) {
  return {
    async referencedFiles(file) {
      try {
        const found = (await workspace.resolveReferences(file)).map(absolutePath);
        return [...new Set(found)].filter(path => path !== file);
      } catch {
        return [];
      }
    }
  } satisfies ReferenceFinder;
}

/** Tells the stale watcher when a watched file changed on disk, which includes a save in the IDE. */
export function ideFileChanges(workspace: WorkspaceCalls) {
  return {
    watch({ files, onChange }) {
      const stops = files.map(path =>
        workspace.watchFile({
          path,
          onChange: () => onChange(path)
        })
      );
      return {
        dispose() {
          for (const stop of stops) {
            stop();
          }
        }
      };
    }
  } satisfies FileChanges;
}
