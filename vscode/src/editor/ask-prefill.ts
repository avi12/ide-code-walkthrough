export interface SelectionEnds {
  /** 0-based lines of the selection's start and end. */
  readonly startLine: number;
  readonly endLine: number;
  readonly isEndAtLineStart: boolean;
}

export interface SelectedLines {
  readonly start: number;
  readonly end: number;
}

/**
 * The 1-based lines a selection covers. A selection that ends at the very start of a line (a whole-line selection)
 * does not include that line.
 */
export const selectedLines = ({ startLine, endLine, isEndAtLineStart }: SelectionEnds) => {
  const isEndOnLaterLine = endLine > startLine;
  const lastLine = isEndAtLineStart && isEndOnLaterLine ? endLine - 1 : endLine;
  return {
    start: startLine + 1,
    end: lastLine + 1
  } satisfies SelectedLines;
};

/** The question the Ask command starts with when code is selected. */
export const selectionQuestion = ({ file, lines }: { file: string; lines: SelectedLines }) => {
  const span = lines.start === lines.end ? `line ${lines.start}` : `lines ${lines.start}-${lines.end}`;
  return `How does this work? (${file}, ${span})`;
};
