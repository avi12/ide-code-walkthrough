package dev.avi.walkthrough.ui

import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.tts.NarrationClip
import dev.avi.walkthrough.tts.NarrationOutcome
import dev.avi.walkthrough.tts.WordBoundary
import java.util.Base64

/** Which step is on screen: the cursor plus the step itself, so a new walkthrough at the same cursor differs. */
internal data class StepKey(
  val cursor: StepCursor,
  val step: WalkthroughStep
) {
  /** A short id the page echoes back, to drop narration that arrives after the step moved on. */
  val id
    get() = "${cursor.turn.value}:${cursor.stepIndex}:${step.hashCode()}"
}

/** What the in-editor step page renders; serialized as is to JSON. */
internal data class StepView(
  val key: String,
  val title: String,
  val explanation: String,
  val mermaid: String?,
  val location: String,
  val area: AreaView?,
  val index: Int,
  val count: Int,
  val isNarrationEnabled: Boolean,
  val isAutoPlay: Boolean,
  val canReplyToPade: Boolean,
  val replyTarget: ReplyTarget
)

/** Narration options from the settings, as the step page needs them. */
internal data class NarrationOptions(
  val isEnabled: Boolean,
  val isAutoPlay: Boolean
)

/** A stretch of the narrated text; [word] is the index of the word it speaks, or -1 for the text between words. */
internal data class SubtitleSpan(
  val text: String,
  val word: Int
)

internal data class NarrationView(
  val key: String,
  val mimeType: String,
  val audio: String,
  val spans: List<SubtitleSpan>,
  val starts: List<Long>
)

internal data class NarrationFailedView(
  val key: String,
  val message: String
)

internal object StepViews {
  fun from(
    key: StepKey,
    count: Int,
    routing: ReplyRouting,
    narration: NarrationOptions
  ) = StepView(
    key = key.id,
    title = key.step.title,
    explanation = key.step.explanation,
    mermaid = key.step.mermaid?.takeIf { it.isNotBlank() },
    location = StepLocation.format(key.step.file, key.step.lines),
    area = AreaView.of(key.step.area),
    index = key.cursor.stepIndex,
    count = count,
    isNarrationEnabled = narration.isEnabled,
    isAutoPlay = narration.isAutoPlay,
    canReplyToPade = routing.canReplyToPade,
    replyTarget = routing.effective
  )

  /** The text read aloud for a step: its narration, or its title when the agent wrote none. */
  fun narrationText(step: WalkthroughStep) = step.narration.ifBlank { step.title }

  fun narration(
    key: StepKey,
    clip: NarrationClip
  ) = NarrationView(
    key = key.id,
    mimeType = clip.mimeType.value,
    audio = Base64.getEncoder().encodeToString(clip.audio),
    spans = Subtitles.spans(text = narrationText(key.step), words = clip.words),
    starts = clip.words.map { it.offsetMilliseconds }
  )

  /** The message that hands a narration outcome to the step page. */
  fun narrationMessage(
    key: StepKey,
    outcome: NarrationOutcome
  ): Pair<OutgoingType, Any> =
    when (outcome) {
      is NarrationOutcome.Ready -> {
        OutgoingType.NARRATION to StepViews.narration(key = key, clip = outcome.clip)
      }

      NarrationOutcome.Disabled -> {
        OutgoingType.NARRATION_FAILED to NarrationFailedView(key.id, "Narration is turned off in Settings")
      }

      is NarrationOutcome.Failed -> {
        OutgoingType.NARRATION_FAILED to NarrationFailedView(key.id, "Could not read this aloud: ${outcome.message}")
      }
    }
}

internal object Subtitles {
  /**
   * Splits [text] into spans, one per spoken word plus the text between them, so the page can highlight each word
   * as it is spoken. A word is found at its reported offset, or else at its next occurrence; a word that cannot be
   * found is skipped (its timing still counts, it just has no span).
   */
  fun spans(
    text: String,
    words: List<WordBoundary>
  ): List<SubtitleSpan> {
    val spans = mutableListOf<SubtitleSpan>()
    var position = 0
    words.forEachIndexed { index, word ->
      val start = locate(text = text, word = word, from = position)
      if (start < 0) {
        return@forEachIndexed
      }
      if (start > position) {
        spans += SubtitleSpan(text.substring(position, start), NOT_A_WORD)
      }
      val end = start + word.text.length
      spans += SubtitleSpan(text.substring(start, end), index)
      position = end
    }
    if (position < text.length) {
      spans += SubtitleSpan(text.substring(position), NOT_A_WORD)
    }
    return spans.toList()
  }

  private fun locate(
    text: String,
    word: WordBoundary,
    from: Int
  ): Int {
    if (word.text.isEmpty()) {
      return -1
    }
    val isAtOffset = word.textOffset >= from && text.startsWith(word.text, word.textOffset)
    return if (isAtOffset) {
      word.textOffset
    } else {
      text.indexOf(word.text, from)
    }
  }

  const val NOT_A_WORD = -1
}
