package dev.avi.walkthrough.voice.glic

import java.awt.Color
import java.awt.Font
import java.awt.RenderingHints
import java.awt.image.BufferedImage
import java.io.ByteArrayOutputStream
import javax.imageio.ImageIO

/**
 * Pictures for Gemini, drawn with plain Java2D: the step's code as large numbered lines when its editor is not on
 * screen to be painted, and the JPEG encoding of any picture. No platform imports.
 */
internal object CodeImage {
  private const val FONT_SIZE = 22
  private const val LINE_HEIGHT = 30
  private const val PADDING = 16
  private const val MAX_WIDTH = 1600
  private const val MAX_LINES = 40
  private const val NUMBER_GAP = 2
  private val BACKGROUND = Color(0x1E1F22)
  private val HIGHLIGHT = Color(0x2E436E)
  private val TEXT = Color(0xDFE1E5)
  private val NUMBERS = Color(0x8C8F94)

  /** The code with [highlighted] (1-based line numbers) on a band; null when there is no code. */
  fun render(
    code: List<CodeLine>,
    highlighted: IntRange
  ): BufferedImage? {
    val shown = code.take(MAX_LINES)
    if (shown.isEmpty()) {
      return null
    }
    val font = Font(Font.MONOSPACED, Font.PLAIN, FONT_SIZE)
    val numberWidth = shown.maxOf { it.number.toString().length } + NUMBER_GAP
    val probe = BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB).createGraphics()
    val charWidth = probe.getFontMetrics(font).charWidth('m')
    probe.dispose()
    val longest = shown.maxOf { it.text.length } + numberWidth
    val width = (PADDING * 2 + longest * charWidth).coerceAtMost(MAX_WIDTH)
    val height = PADDING * 2 + shown.size * LINE_HEIGHT
    val image = BufferedImage(width, height, BufferedImage.TYPE_INT_RGB)
    val graphics = image.createGraphics()
    graphics.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON)
    graphics.color = BACKGROUND
    graphics.fillRect(0, 0, width, height)
    graphics.font = font
    val ascent = graphics.fontMetrics.ascent
    shown.forEachIndexed { index, line ->
      val top = PADDING + index * LINE_HEIGHT
      if (line.number in highlighted) {
        graphics.color = HIGHLIGHT
        graphics.fillRect(0, top, width, LINE_HEIGHT)
      }
      val baseline = top + ascent
      graphics.color = NUMBERS
      graphics.drawString(line.number.toString().padStart(numberWidth - NUMBER_GAP), PADDING, baseline)
      graphics.color = TEXT
      graphics.drawString(line.text.replace("\t", "    "), PADDING + numberWidth * charWidth, baseline)
    }
    graphics.dispose()
    return image
  }

  /** An RGB image as a JPEG, or null when the JDK has no JPEG writer. */
  fun jpeg(image: BufferedImage): Picture? {
    val bytes = ByteArrayOutputStream()
    val isWritten = ImageIO.write(image, "jpg", bytes)
    return if (isWritten) {
      Picture(jpeg = bytes.toByteArray(), width = image.width, height = image.height)
    } else {
      null
    }
  }
}
