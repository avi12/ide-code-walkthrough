package dev.avi.walkthrough.voice.glic

import dev.avi.walkthrough.voice.Caption
import dev.avi.walkthrough.voice.Captions

/** A caption shown in the chat, with the line of Gemini's page it was read from. */
internal data class LineCaption(
  val line: CaptionLineId,
  val caption: Caption
)

/**
 * The chat's captions from the lines the extension reads off Gemini's page: a line that grows replaces itself, a new
 * line is added, and only the latest [Captions.MAX_CAPTIONS] stay. Pure.
 */
internal object ScrapedCaptions {
  fun apply(
    lines: List<LineCaption>,
    report: BridgeReport.Caption
  ): List<LineCaption> {
    val caption = Caption(speaker = report.speaker, text = report.text, isOpen = !report.isFinal)
    val isKnown = lines.any { it.line == report.line }
    if (isKnown) {
      return lines.map { line -> line.takeIf { it.line != report.line } ?: line.copy(caption = caption) }
    }
    return (lines + LineCaption(line = report.line, caption = caption)).takeLast(Captions.MAX_CAPTIONS)
  }
}
