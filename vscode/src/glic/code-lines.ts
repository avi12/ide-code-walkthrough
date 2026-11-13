import type { LineRange } from "@ide-code-walkthrough/shared";

import { spanOf } from "@/vscode/src/editor/line-math.ts";

/** The step's lines of a document, numbered from 1, clamped to the document; undefined for an empty document. */
export function codeLinesOf({ documentLines, range }: { documentLines: readonly string[]; range: LineRange }) {
  const span = spanOf({
    range,
    lineCount: documentLines.length
  });
  if (span === undefined) {
    return undefined;
  }

  return documentLines.slice(span.startLine, span.endLine + 1).map((text, index) => ({
    number: span.startLine + index + 1,
    text
  }));
}
