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

  @Test
  fun `the page's tooltip message carries the text and the hovered element's box`() {
    val message = PageMessages.parse("""{"type":"tooltip","text":"New chat","x":10,"y":4,"w":26,"h":26}""")
    assertEquals(PageMessage.Tooltip("New chat", java.awt.Rectangle(10, 4, 26, 26)), message)
  }
}
