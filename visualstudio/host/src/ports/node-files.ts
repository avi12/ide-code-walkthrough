import { watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import { readFile } from "node:fs/promises";

import type { FileChanges, ReferenceFinder, ReliancePorts } from "@ide-code-walkthrough/shared/reliance";

import { diskFileHasher } from "@/shared/src/node/files/disk-file-hasher.ts";
import { splitLines } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** How many lines a file has, as the editor counts them; undefined when it can't be read. */
export async function lineCountOf(file: string) {
  try {
    return splitLines(await readFile(file, "utf8")).length;
  } catch {
    return undefined;
  }
}

/** No language service answers here, so no file is known to refer to another. */
const NO_REFERENCES = {
  referencedFiles: () => Promise.resolve([])
} satisfies ReferenceFinder;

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

export const nodeReliance = {
  references: NO_REFERENCES,
  hasher: diskFileHasher,
  changes: fileChanges
} satisfies ReliancePorts;
