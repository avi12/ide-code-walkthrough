package dev.avi.walkthrough.ui

import dev.avi.walkthrough.tts.WordBoundary
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal class SubtitlesTest {
  private fun word(
    text: String,
    offset: Int
  ) = WordBoundary(offsetMilliseconds = 0, durationMilliseconds = 100, text = text, textOffset = offset)

  @Test
  fun `splits text into words and the gaps between them`() {
    val spans = Subtitles.spans("Hi, there.", listOf(word("Hi", 0), word("there", 4)))
    val expected =
      listOf(
        SubtitleSpan("Hi", 0),
        SubtitleSpan(", ", Subtitles.NOT_A_WORD),
        SubtitleSpan("there", 1),
        SubtitleSpan(".", Subtitles.NOT_A_WORD)
      )
    assertEquals(expected, spans)
  }

  @Test
  fun `finds a word by searching when its offset is wrong, and skips one that is missing`() {
    val spans = Subtitles.spans("one two", listOf(word("one", 5), word("zzz", 0), word("two", 99)))
    val expected = listOf(SubtitleSpan("one", 0), SubtitleSpan(" ", Subtitles.NOT_A_WORD), SubtitleSpan("two", 2))
    assertEquals(expected, spans)
  }

  @Test
  fun `no word timings leave the whole text as one span`() {
    assertEquals(listOf(SubtitleSpan("plain", Subtitles.NOT_A_WORD)), Subtitles.spans("plain", emptyList()))
  }

  @Test
  fun `the joined spans always give back the text`() {
    val text = "Start on the left: the popup sends a request."
    val parts = text.split(" ")
    val offsets = parts.runningFold(0) { offset, part -> offset + part.length + 1 }
    val spans = Subtitles.spans(text, parts.zip(offsets) { part, offset -> word(part, offset) })
    assertEquals(text, spans.joinToString("") { it.text })
  }
}
