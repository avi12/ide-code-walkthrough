package dev.avi.walkthrough.voice

/** Who a live caption belongs to. */
internal enum class Speaker { USER, GEMINI }

/** One line of live captions; an open line still grows with the next fragment from the same speaker. */
internal data class Caption(
  val speaker: Speaker,
  val text: String,
  val isOpen: Boolean
)

/** The live captions, ported from the reference's `captions.ts`. Pure. */
internal object Captions {
  const val MAX_CAPTIONS = 8

  /** Joins a transcription fragment onto the speaker's open line, or starts a new line; keeps the latest lines. */
  fun append(
    captions: List<Caption>,
    speaker: Speaker,
    text: String
  ): List<Caption> {
    val last = captions.lastOrNull()
    val isSameLine = last != null && last.isOpen && last.speaker == speaker
    if (isSameLine && last != null) {
      return captions.dropLast(1) + last.copy(text = last.text + text)
    }
    return (close(captions) + Caption(speaker = speaker, text = text.trimStart(), isOpen = true)).takeLast(MAX_CAPTIONS)
  }

  /** Ends every line, so the next fragment starts a new one (at the end of a turn). */
  fun close(captions: List<Caption>) = captions.map { it.copy(isOpen = false) }
}
