package dev.avi.walkthrough.ui

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import java.awt.Cursor

internal class PageCursorsTest {
  @Test
  fun `a button's pointer is a hand, prose is a text cursor, anything else the default`() {
    assertEquals(Cursor.HAND_CURSOR, PageCursors.of("pointer").type)
    assertEquals(Cursor.TEXT_CURSOR, PageCursors.of("text").type)
    assertEquals(Cursor.TEXT_CURSOR, PageCursors.of("auto").type)
    assertEquals(Cursor.DEFAULT_CURSOR, PageCursors.of("default").type)
    assertEquals(Cursor.DEFAULT_CURSOR, PageCursors.of("not-allowed").type)
  }

  @Test
  fun `the page's cursor message carries the css name`() {
    assertEquals(PageMessage.SetCursor("pointer"), PageMessages.parse("""{"type":"cursor","cursor":"pointer"}"""))
  }
}
