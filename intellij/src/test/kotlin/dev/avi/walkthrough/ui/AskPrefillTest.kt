package dev.avi.walkthrough.ui

import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.awt.Color

internal class AskPrefillTest {
  @Test
  fun `names the file and lines of the selection`() {
    assertEquals(
      "How does this work? (src/a.kt, lines 3-9)",
      AskPrefill.forSelection(ProjectPath("src/a.kt"), LineRange(3, 9))
    )
    assertEquals("How does this work? (a.kt, line 4)", AskPrefill.forSelection(ProjectPath("a.kt"), LineRange(4, 4)))
  }

  @Test
  fun `a whole-line selection does not count the line it ends at`() {
    assertEquals(LineRange(3, 5), AskPrefill.selectedLines(startLine = 2, endLine = 5, isEndAtLineStart = true))
    assertEquals(LineRange(3, 6), AskPrefill.selectedLines(startLine = 2, endLine = 5, isEndAtLineStart = false))
    assertEquals(LineRange(3, 3), AskPrefill.selectedLines(startLine = 2, endLine = 2, isEndAtLineStart = true))
  }

  @Test
  fun `step lines are clamped to the document`() {
    assertEquals(9..19, DocumentLines.clamp(start = 10, end = 20, lineCount = 50))
    assertEquals(9..9, DocumentLines.clamp(start = 10, end = 80, lineCount = 10))
    assertEquals(4..4, DocumentLines.clamp(start = 60, end = 80, lineCount = 5))
    assertNull(DocumentLines.clamp(start = 1, end = 1, lineCount = 0))
  }

  @Test
  fun `css values from swing ones`() {
    assertEquals("#3574f0", Css.color(Color(0x35, 0x74, 0xF0)))
    assertEquals("rgba(0, 0, 0, 0.502)", Css.color(Color(0, 0, 0, 128)))
    assertEquals("\"My \\\"Font\\\"\", sans-serif", Css.fontFamily("My \"Font\"", "sans-serif"))
  }
}
