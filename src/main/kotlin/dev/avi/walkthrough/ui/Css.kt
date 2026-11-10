package dev.avi.walkthrough.ui

import java.awt.Color
import java.util.Locale

/** CSS values from Swing ones, for the theme the pages get. */
internal object Css {
  private const val OPAQUE = 255
  private const val ALPHA_SCALE = 255.0

  fun color(color: Color): String {
    val isOpaque = color.alpha == OPAQUE
    if (isOpaque) {
      return "#%02x%02x%02x".format(color.red, color.green, color.blue)
    }
    val alpha = "%.3f".format(Locale.ROOT, color.alpha / ALPHA_SCALE)
    return "rgba(${color.red}, ${color.green}, ${color.blue}, $alpha)"
  }

  /** A font stack: the IDE's font first (quoted, with quotes escaped), then the [fallback] stack. */
  fun fontFamily(
    name: String,
    fallback: String
  ): String {
    val escaped = name.replace("\\", "\\\\").replace("\"", "\\\"")
    return "\"$escaped\", $fallback"
  }

  fun pixels(size: Int) = "${size}px"
}
