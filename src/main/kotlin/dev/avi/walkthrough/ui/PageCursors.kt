package dev.avi.walkthrough.ui

import java.awt.Cursor

/** Maps the CSS cursor the page reports to the AWT cursor the editor shows. */
internal object PageCursors {
  fun of(css: String): Cursor =
    when (css) {
      "pointer" -> Cursor.getPredefinedCursor(Cursor.HAND_CURSOR)
      "text", "auto" -> Cursor.getPredefinedCursor(Cursor.TEXT_CURSOR)
      else -> Cursor.getDefaultCursor()
    }
}
