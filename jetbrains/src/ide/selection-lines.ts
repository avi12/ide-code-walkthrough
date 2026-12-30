import { selectedLines, selectionQuestion } from "@ide-code-walkthrough/shared/editor";

/** A path relative to `root`, with forward slashes; the path itself when it lies outside `root`. */
export function relativeTo({ root, path }: { root: string | undefined; path: string }) {
  const normalized = path.replaceAll("\\", "/");
  const prefix = root === undefined ? undefined : `${root.replaceAll("\\", "/").replace(/\/$/, "")}/`;
  return prefix !== undefined && normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
}

/** The question the Ask action starts the chat prompt with when code is selected; null when nothing is. */
export function selectionPrefill({
  root,
  editor
}: {
  root: string | undefined;
  editor: {
    readonly path: string | null;
    readonly text: string;
    readonly selectionStart: number;
    readonly selectionEnd: number;
  } | null;
}) {
  if (editor === null || editor.path === null || editor.selectionStart === editor.selectionEnd) {
    return null;
  }

  const { text, selectionStart, selectionEnd } = editor;
  function lineAt(offset: number) {
    return text.slice(0, offset).split("\n").length - 1;
  }

  return selectionQuestion({
    file: relativeTo({
      root,
      path: editor.path
    }),
    lines: selectedLines({
      startLine: lineAt(selectionStart),
      endLine: lineAt(selectionEnd),
      isEndAtLineStart: text.slice(0, selectionEnd).endsWith("\n")
    })
  });
}
