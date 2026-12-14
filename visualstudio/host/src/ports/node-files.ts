import { createHash } from "node:crypto";
import { watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { lstat, readdir, readFile, stat } from "node:fs/promises";
import { posix } from "node:path";

import { contentHash } from "@ide-code-walkthrough/shared";
import type { ProjectPath } from "@ide-code-walkthrough/shared";
import type { DirectoryEntry, ProjectFiles } from "@ide-code-walkthrough/shared/host/tools";
import type { FileChanges, FileHasher, ReferenceFinder, ReliancePorts } from "@ide-code-walkthrough/shared/reliance";
import { MAX_HASHED_FILE_BYTES } from "@ide-code-walkthrough/shared/reliance";

import { splitLines } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** `path` (relative, forward slashes, "" for the root) under `root`. */
export function underRoot({ root, path }: { root: string; path: string }) {
  return path === "" ? root : posix.join(root, path);
}

/** The project folder's files; links are not followed. */
export function nodeProjectFiles(root: string) {
  return {
    async list(path) {
      try {
        const entries = await readdir(
          underRoot({
            root,
            path
          }),
          { withFileTypes: true }
        );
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
      const file = underRoot({
        root,
        path
      });
      try {
        const info = await lstat(file);
        return info.isFile() ? new Uint8Array(await readFile(file)) : undefined;
      } catch {
        return undefined;
      }
    }
  } satisfies ProjectFiles;
}

/** A file's lines as the editor counts them; undefined when it can't be read. */
export async function readLinesOf(file: string) {
  try {
    return splitLines(await readFile(file, "utf8"));
  } catch {
    return undefined;
  }
}

export function lineReader(root: string | undefined) {
  return async (file: ProjectPath) =>
    root === undefined
      ? undefined
      : await readLinesOf(
          underRoot({
            root,
            path: file
          })
        );
}

/** No language service answers here, so no file is known to refer to another. */
const NO_REFERENCES = {
  referencedFiles: () => Promise.resolve([])
} satisfies ReferenceFinder;

/** SHA-256 of the file's bytes; files over 1 MB are not tracked, as in VS Code. */
const fileHasher = {
  async hash(file) {
    try {
      const info = await stat(file);
      if (info.size > MAX_HASHED_FILE_BYTES) {
        return undefined;
      }

      return contentHash(
        createHash("sha256")
          .update(await readFile(file))
          .digest("hex")
      );
    } catch {
      return undefined;
    }
  }
} satisfies FileHasher;

/** One `fs.watch` per file; a file that can't be watched (missing) is skipped. */
const fileChanges = {
  watch({ files, onChange }) {
    const watchers: FSWatcher[] = [];
    for (const file of files) {
      try {
        watchers.push(
          watch(file, () => {
            onChange(file);
          })
        );
      } catch {
        // A missing file has no changes to report until a reload recreates the watch
        continue;
      }
    }
    return {
      dispose() {
        for (const watcher of watchers) {
          watcher.close();
        }
      }
    };
  }
} satisfies FileChanges;

export function nodeReliance() {
  return {
    references: NO_REFERENCES,
    hasher: fileHasher,
    changes: fileChanges
  } satisfies ReliancePorts;
}
