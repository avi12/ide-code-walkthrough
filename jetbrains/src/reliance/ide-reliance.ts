import { absolutePath, type FileChanges, type ReferenceFinder } from "@ide-code-walkthrough/shared/reliance";

import type { watchFile } from "@/jetbrains/src/reliance/file-watch.ts";

/** The files a file refers to, as the IDE's own code insight resolves them. */
export function ideReferences(resolveReferences: (path: string) => Promise<string[]>) {
  return {
    async referencedFiles(file) {
      try {
        const found = (await resolveReferences(file)).map(absolutePath);
        return [...new Set(found)].filter(path => path !== file);
      } catch {
        return [];
      }
    }
  } satisfies ReferenceFinder;
}

/** Tells the stale watcher when a watched file changed on disk, which includes a save in the IDE. */
export function ideFileChanges(watchOne: typeof watchFile) {
  return {
    watch({ files, onChange }) {
      const stops = files.map(path =>
        watchOne({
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
