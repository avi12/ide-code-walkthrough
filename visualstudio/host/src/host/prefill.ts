import { posix } from "node:path";

import { selectedLines, selectionQuestion } from "@ide-code-walkthrough/shared/editor";

import type { Selection } from "@/shared/src/walkthrough/contracts/visual-studio.ts";

/** `file` relative to `root` when it is inside it, as VS Code's `asRelativePath` words it; else as given. */
function relativeTo({ root, file }: { root: string | undefined; file: string }) {
  if (root === undefined) {
    return file;
  }

  const relative = posix.relative(root.toLowerCase(), file.toLowerCase());
  const isInside = relative !== "" && !relative.startsWith("..") && !posix.isAbsolute(relative);
  return isInside ? file.slice(root.length).replace(/^\/+/, "") : file;
}
/** The question the prompt starts with when the user asks about a selection; null when nothing is selected. */
export function prefillOf({ root, selection }: { root: string | undefined; selection: Selection | null }) {
  if (selection === null) {
    return null;
  }

  return selectionQuestion({
    file: relativeTo({
      root,
      file: selection.file
    }),
    lines: selectedLines(selection)
  });
}
