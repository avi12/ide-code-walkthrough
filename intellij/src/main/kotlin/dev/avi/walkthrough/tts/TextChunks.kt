package dev.avi.walkthrough.tts

/** A piece of the narrated text sent in one request, and where it starts in the whole text. */
internal data class TextChunk(
  val text: String,
  val start: Int
)

/** Our chunk size and cut points, not the service's: a sentence end past half the chunk beats the last space. */
internal object TextChunks {
  const val MAX_CHUNK_LENGTH = 3000
  private val SENTENCE_ENDS = listOf(". ", "! ", "? ", "\n")
  private const val MIN_SENTENCE_CUT_RATIO = 0.5

  fun split(
    text: String,
    maxLength: Int = MAX_CHUNK_LENGTH
  ): List<TextChunk> {
    val chunks = mutableListOf<TextChunk>()
    var start = 0
    while (start < text.length) {
      val end = chunkEnd(text = text, start = start, maxLength = maxLength)
      val chunk = text.substring(start, end)
      if (chunk.isNotBlank()) {
        chunks += TextChunk(text = chunk, start = start)
      }
      start = end
    }
    return chunks.toList()
  }

  private fun chunkEnd(
    text: String,
    start: Int,
    maxLength: Int
  ): Int {
    val limit = minOf(start + maxLength, text.length)
    val isLastChunk = limit == text.length
    if (isLastChunk) {
      return limit
    }
    val candidate = text.substring(start, limit)
    val sentenceEnd = SENTENCE_ENDS.maxOf { candidate.lastIndexOf(it) }
    val isSentenceEndLateEnough = sentenceEnd > maxLength * MIN_SENTENCE_CUT_RATIO
    if (isSentenceEndLateEnough) {
      return start + sentenceEnd + 1
    }
    val space = candidate.lastIndexOf(' ')
    if (space > 0) {
      return start + space
    }
    return limit
  }
}

/** Word boundaries name the spoken word but not where it sits, so each is found after the previous one. */
internal class WordLocator(
  private val text: String,
  start: Int = 0
) {
  private var cursor = start

  fun locate(word: String): Int? {
    val index = text.indexOf(word, cursor)
    if (index < 0) {
      return null
    }
    cursor = index + word.length
    return index
  }
}
