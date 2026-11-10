package dev.avi.walkthrough.ui

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath

internal object AskPrefill {
  /** The question the Ask action starts with when code is selected. */
  fun forSelection(
    file: ProjectPath,
    lines: LineRange
  ): String {
    val isOneLine = lines.start == lines.end
    val span =
      if (isOneLine) {
        "line ${lines.start}"
      } else {
        "lines ${lines.start}-${lines.end}"
      }
    return "How does this work? (${file.value}, $span)"
  }

  /**
   * The 1-based lines a selection covers, from the 0-based lines of its ends. A selection that ends at the very
   * start of a line (a whole-line selection) does not include that line.
   */
  fun selectedLines(
    startLine: Int,
    endLine: Int,
    isEndAtLineStart: Boolean
  ): LineRange {
    val isEndOnLaterLine = endLine > startLine
    val lastLine =
      if (isEndAtLineStart && isEndOnLaterLine) {
        endLine - 1
      } else {
        endLine
      }
    return LineRange(start = startLine + 1, end = lastLine + 1)
  }
}
