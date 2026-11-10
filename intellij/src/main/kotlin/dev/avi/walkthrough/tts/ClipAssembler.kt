package dev.avi.walkthrough.tts

import java.io.ByteArrayOutputStream

/** What one request returned: its chunk of the text, the mp3 bytes and the words with their own-request offsets. */
internal class SpokenChunk(
  val chunk: TextChunk,
  val audio: ByteArray,
  val words: List<SpokenWord>
)

/** Joins the chunks' audio into one clip and puts every word on the joined timeline and in the original text. */
internal object ClipAssembler {
  private const val BITS_PER_BYTE = 8L
  private const val MILLISECONDS_PER_SECOND = 1000L

  /** The mp3 format is constant bit rate (its name states the rate), so a byte count is a duration. */
  fun mp3Milliseconds(byteCount: Long) =
    byteCount * BITS_PER_BYTE * MILLISECONDS_PER_SECOND / EdgeTtsConstants.MP3_BITS_PER_SECOND

  fun assemble(
    text: String,
    chunks: List<SpokenChunk>
  ): NarrationClip {
    // Boundaries spell words as they were sent, with straightened quotes: same length, so indexes carry over
    val spokenText = Ssml.sanitize(text)
    val audio = ByteArrayOutputStream()
    val words = mutableListOf<WordBoundary>()
    chunks.forEach { spoken ->
      val chunkStartMilliseconds = mp3Milliseconds(audio.size().toLong())
      val locator = WordLocator(text = spokenText, start = spoken.chunk.start)
      spoken.words.forEach { word ->
        locator.locate(word.text)?.let { textOffset ->
          words +=
            WordBoundary(
              offsetMilliseconds = chunkStartMilliseconds + word.offsetTicks / EdgeTtsConstants.TICKS_PER_MILLISECOND,
              durationMilliseconds = word.durationTicks / EdgeTtsConstants.TICKS_PER_MILLISECOND,
              text = text.substring(textOffset, textOffset + word.text.length),
              textOffset = textOffset
            )
        }
      }
      audio.writeBytes(spoken.audio)
    }
    return NarrationClip(mimeType = AudioMimeType.MP3, audio = audio.toByteArray(), words = words.toList())
  }
}
