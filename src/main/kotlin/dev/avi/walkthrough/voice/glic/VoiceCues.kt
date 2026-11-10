package dev.avi.walkthrough.voice.glic

import dev.avi.walkthrough.voice.VoiceCommand

/**
 * The spoken-cue protocol: glic has no function calling, so the brief asks Gemini to say one of these fixed English
 * phrases whenever it wants the IDE to act, and [CueParser] finds them in Gemini's captions. The one list both use.
 */
internal enum class VoiceCue(
  val phrase: String,
  val argument: CueArgument
) {
  WALK_THROUGH("Starting a walkthrough", CueArgument.TEXT),
  NEXT_STEP("Showing the next step", CueArgument.NONE),
  PREVIOUS_STEP("Showing the previous step", CueArgument.NONE),
  GO_TO_STEP("Showing step", CueArgument.NUMBER),
  ASK_AGENT("Asking the coding agent", CueArgument.TEXT),
  SEND_TO_PADE("Sending to PADE", CueArgument.TEXT),
  STOP("Stopping the walkthrough", CueArgument.NONE),
  END_VOICE_SESSION("Ending the voice session", CueArgument.NONE);

  /** Case and spacing do not matter, and captions may write "walkthrough" as "walk-through" or "walk through". */
  val pattern by lazy {
    val words = phrase.split(' ').map { word -> WORD_VARIANTS[word.lowercase()] ?: Regex.escape(word) }
    Regex("\\b${words.joinToString("\\s+")}\\b", RegexOption.IGNORE_CASE)
  }

  private companion object {
    val WORD_VARIANTS = mapOf("walkthrough" to "walk[\\s-]?through")
  }
}

/** What follows a cue's phrase. */
internal enum class CueArgument { NONE, TEXT, NUMBER }

/** Finds the cues in one of Gemini's caption lines, in the order Gemini said them. Pure. */
internal object CueParser {
  private val LEAD = Regex("^[\\s:,;\\-–—]+")
  private val LEADING_PREPOSITION = Regex("^(about|on|for|of)\\s+", RegexOption.IGNORE_CASE)
  private val SENTENCE_END = Regex("[.!?](?=\\s|$)")
  private val TRAILING_FULL_STOP = Regex("[.!]+$")
  private val NUMBER = Regex("^\\s*(?:number\\s+)?(\\d+|[a-z]+)\\b", RegexOption.IGNORE_CASE)
  private val NUMBER_WORDS =
    listOf(
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
      "eleven",
      "twelve",
      "thirteen",
      "fourteen",
      "fifteen",
      "sixteen",
      "seventeen",
      "eighteen",
      "nineteen",
      "twenty"
    ).withIndex().associate { (index, word) -> word to index + 1 }
  private const val MAX_TEXT_CHARS = 600

  private data class Found(
    val cue: VoiceCue,
    val start: Int,
    val end: Int
  )

  fun parse(line: String): List<VoiceCommand> {
    val text = line.replace('’', '\'').replace(Regex("\\s+"), " ")
    val found =
      VoiceCue.entries
        .flatMap { cue ->
          cue.pattern.findAll(text).map {
            Found(
              cue = cue,
              start = it.range.first,
              end =
                it.range.last + 1
            )
          }
        }.sortedBy { it.start }
    return found.mapIndexedNotNull { index, cue ->
      val nextStart = found.getOrNull(index + 1)?.start ?: text.length
      command(cue = cue.cue, after = text.substring(cue.end, nextStart))
    }
  }

  private fun command(
    cue: VoiceCue,
    after: String
  ): VoiceCommand? =
    when (cue) {
      VoiceCue.WALK_THROUGH -> sentence(after)?.let { VoiceCommand.WalkThrough(it) }
      VoiceCue.NEXT_STEP -> VoiceCommand.NextStep
      VoiceCue.PREVIOUS_STEP -> VoiceCommand.PreviousStep
      VoiceCue.GO_TO_STEP -> stepNumber(after)?.let { VoiceCommand.GoToStep(it - 1) }
      VoiceCue.ASK_AGENT -> sentence(after)?.let { VoiceCommand.Reply(text = it, isToPade = false) }
      VoiceCue.SEND_TO_PADE -> sentence(after)?.let { VoiceCommand.Reply(text = it, isToPade = true) }
      VoiceCue.STOP -> VoiceCommand.Stop
      VoiceCue.END_VOICE_SESSION -> VoiceCommand.EndVoiceSession
    }

  /** The words after a cue up to the end of their sentence, keeping a question mark. */
  private fun sentence(after: String): String? {
    val rest = after.replace(LEAD, "").replace(LEADING_PREPOSITION, "")
    val end =
      SENTENCE_END
        .find(rest)
        ?.range
        ?.first
        ?.let { it + 1 } ?: rest.length
    return rest
      .take(end)
      .trim()
      .replace(TRAILING_FULL_STOP, "")
      .trim()
      .take(MAX_TEXT_CHARS)
      .takeIf { it.isNotEmpty() }
  }

  private fun stepNumber(after: String): Int? {
    val word =
      NUMBER
        .find(after)
        ?.groupValues
        ?.get(1)
        ?.lowercase() ?: return null
    val number = word.toIntOrNull() ?: NUMBER_WORDS[word] ?: return null
    return number.takeIf { it >= 1 }
  }
}
