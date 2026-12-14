import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { ProjectPath } from "@ide-code-walkthrough/shared";

/** What the IDE knows of a file's text, unsaved edits included; `null` when it has none. */
export type DocumentReader = (path: string) => Promise<{ readonly text: string } | null>;

/** The text's lines, whichever line break it uses. */
export function linesOf(text: string) {
  return text.split(/\r\n|\r|\n/);
}

/** A project file's lines as the IDE holds them (so unsaved edits count), else from disk; undefined when neither works. */
export function projectLineReader({ root, readDocument }: { root: string | undefined; readDocument: DocumentReader }) {
  return async (file: ProjectPath) => {
    if (root === undefined) {
      return undefined;
    }

    const path = join(root, file);
    try {
      const document = await readDocument(path);
      return linesOf(document === null ? await readFile(path, "utf8") : document.text);
    } catch {
      return undefined;
    }
  };
}
