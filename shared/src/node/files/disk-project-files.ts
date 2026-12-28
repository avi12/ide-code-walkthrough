import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { DirectoryEntry, ProjectFiles } from "@/shared/src/host/tools/project-tools.ts";

/** The project folder's files from disk for the API agents' read-only tools; symbolic links are not followed. */
export function diskProjectFiles(root: string) {
  return {
    async list(path) {
      try {
        const entries = await readdir(join(root, path), { withFileTypes: true });
        return entries
          .filter(entry => !entry.isSymbolicLink())
          .map(
            entry =>
              ({
                name: entry.name,
                isDirectory: entry.isDirectory()
              }) satisfies DirectoryEntry
          );
      } catch {
        return undefined;
      }
    },
    async read(path) {
      const file = join(root, path);
      try {
        const stat = await lstat(file);
        return stat.isFile() ? await readFile(file) : undefined;
      } catch {
        return undefined;
      }
    }
  } satisfies ProjectFiles;
}
