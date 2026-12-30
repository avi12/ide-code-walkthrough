import { selectedLines, selectionQuestion } from "@ide-code-walkthrough/shared/editor";

import type { Selection } from "@/shared/src/walkthrough/contracts/visual-studio.ts";

/** `file` relative to `root` when it is inside it, as VS Code's `asRelativePath` words it; else as given. */
function relativeTo({ root, file }: { root: string | undefined; file: string }) {
  if (root === undefined) {
    return file;
  }

  const folder = root.endsWith("/") ? root : `${root}/`;
  return file.toLowerCase().startsWith(folder.toLowerCase()) ? file.slice(folder.length) : file;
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
