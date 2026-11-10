package dev.avi.walkthrough.ui

/** Which lines of a document a step covers, 0-based and inclusive, clamped to the document. */
internal object DocumentLines {
  fun clamp(
    start: Int,
    end: Int,
    lineCount: Int
  ): IntRange? {
    if (lineCount <= 0) {
      return null
    }
    val last = lineCount - 1
    val first = (start - 1).coerceIn(0, last)
    return first..(end - 1).coerceIn(first, last)
  }
}
