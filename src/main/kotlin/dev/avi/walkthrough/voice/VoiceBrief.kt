package dev.avi.walkthrough.voice

import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep

/** What the IDE tells Gemini about a change: out loud (it answers the turn) or quietly (context only). */
internal sealed interface Briefing {
  val text: String

  /** Gemini answers this turn by voice, e.g. when the walkthrough the user asked for arrives. */
  data class Spoken(
    override val text: String
  ) : Briefing

  /** Gemini keeps this as context and stays silent, e.g. when the user clicks to another step. */
  data class Quiet(
    override val text: String
  ) : Briefing
}

/** The words Gemini is briefed with: its instructions, the step on screen, and what each tool call did. Pure. */
internal object VoiceBrief {
  /** Marks the IDE's own turns, so Gemini tells them from the user's words. */
  const val IDE_PREFIX = "[IDE]"
  const val MAX_FIELD_CHARS = 1500

  /** Shared with the subscription engine's brief (`voice/glic/GlicBrief`). */
  val ROLE =
    """
    You are the voice of Code Walkthrough, a plugin in the user's JetBrains IDE. The user is a software engineer with their project open, and talks to you hands-free.
    """.trimIndent()

  private val TOOLS =
    """
    How you act:
    - When the user asks how something in the project works, or anything else that needs the project's code, call walk_through with their question. Never guess about code you have not been given. It takes a minute or two, so say in one short sentence that you are looking into it, then wait.
    - When the user says next, back, previous or go to a step, call next_step, previous_step or go_to_step.
    - When the user asks about the step on screen, answer from the IDE context yourself. Call reply only when that context cannot answer it. Set to_pade only when the user asks to send it to PADE.
    - When the user says stop or cancel, call stop. When they say goodbye or ask to end the voice session, say a short goodbye and call end_voice_session.
    """.trimIndent()

  private val CONTEXT =
    """
    Messages that start with $IDE_PREFIX come from the IDE, not from the user: the walkthrough on screen, the step the user is looking at, and answers that arrive from the coding agent. Trust them for every file name, line and fact about the code, and read the newest one again before you answer about the code.
    """.trimIndent()

  /** Shared with the subscription engine's brief. */
  val STYLE =
    """
    How you talk:
    - Stay brief: one to three natural spoken sentences, unless the user asks for more.
    - No markdown, no lists, no reading out symbols or paths character by character. Say file and function names naturally, and line numbers as words.
    - When something is unclear, ask one short question instead of guessing.
    """.trimIndent()

  fun instructions(language: LiveLanguage) = listOf(ROLE, TOOLS, CONTEXT, STYLE, language.rule).joinToString("\n")

  /** The step on screen as Gemini needs it: where it is, what it explains and how it would be read aloud. */
  fun stepContext(snapshot: SessionSnapshot): String? {
    val cursor = snapshot.cursor ?: return null
    val step = snapshot.currentStep ?: return null
    val walkthrough = snapshot.turns.firstOrNull { it.id == cursor.turn }?.walkthrough ?: return null
    return listOf(
      "Walkthrough \"${walkthrough.title}\".",
      stepLine(step = step, index = cursor.stepIndex, count = snapshot.stepCount),
      "Explanation: ${capped(step.explanation)}",
      "Spoken version: ${capped(step.narration)}"
    ).joinToString("\n")
  }

  private fun stepLine(
    step: WalkthroughStep,
    index: Int,
    count: Int
  ): String {
    val isOneLine = step.lines.start == step.lines.end
    val lines =
      if (isOneLine) {
        "line ${step.lines.start}"
      } else {
        "lines ${step.lines.start} to ${step.lines.end}"
      }
    return "Step ${index + 1} of $count: \"${step.title}\", in ${step.file.value}, $lines."
  }

  /** The walkthrough that just arrived, for Gemini to introduce and then explain its first step. */
  fun walkthroughArrived(
    walkthrough: Walkthrough,
    snapshot: SessionSnapshot
  ): String {
    val step = stepContext(snapshot).orEmpty()
    return listOf(
      "$IDE_PREFIX The walkthrough the user asked for is on screen: \"${walkthrough.title}\", " +
        "${walkthrough.steps.size} steps. Summary: ${capped(walkthrough.summary)}",
      step,
      "Tell the user in one sentence what it covers, then explain the first step briefly."
    ).filter { it.isNotEmpty() }.joinToString("\n")
  }

  fun answerArrived(text: String) =
    "$IDE_PREFIX The coding agent answered: ${capped(text)}\nTell the user the gist briefly."

  fun stepShown(snapshot: SessionSnapshot) =
    stepContext(snapshot)?.let { "$IDE_PREFIX The user is now looking at:\n$it" }

  const val WALK_THROUGH_STARTED =
    "Started: the coding agent is reading the project. Its walkthrough arrives as an $IDE_PREFIX message in a " +
      "minute or two. Until then, tell the user in one short sentence that you are looking into it."

  const val STOPPED = "Stopped the coding agent's run."

  const val ENDING = "The voice session ends after your goodbye."

  /** The answer to a step move: the step now on screen to explain, or why the cursor did not move. */
  fun stepMoved(
    before: SessionSnapshot,
    after: SessionSnapshot
  ): String {
    val step = stepContext(after)
    val hasMoved = after.cursor != before.cursor
    return when {
      step == null -> "No walkthrough is on screen yet. Offer to walk through something."
      hasMoved -> "Now on screen:\n$step\nExplain this step to the user briefly."
      else -> "There is no such step. The walkthrough has ${after.stepCount} steps; still on screen:\n$step"
    }
  }

  /** The answer to a reply: where it went, and that the agent's answer arrives later. */
  fun replySent(
    isToPade: Boolean,
    wasPadeRequested: Boolean
  ): String {
    val isPadeMissing = wasPadeRequested && !isToPade
    return when {
      isToPade -> "Sent to the PADE session; the conversation continues there."
      isPadeMissing -> "No PADE session is linked, so it went to the coding agent; its answer arrives later."
      else -> "Sent to the coding agent; its answer arrives as an $IDE_PREFIX message in a minute or so."
    }
  }

  fun capped(
    text: String,
    limit: Int = MAX_FIELD_CHARS
  ): String {
    val trimmed = text.trim()
    val isLong = trimmed.length > limit
    return if (isLong) {
      "${trimmed.take(limit)}..."
    } else {
      trimmed
    }
  }
}

/**
 * Decides which session changes Gemini hears about, so it is never told twice: a step a tool call already reported
 * is skipped. Not thread-safe; one owner calls it (the voice session, on the UI thread).
 */
internal class BriefingTracker(
  private var previous: SessionSnapshot
) {
  private var briefedCursor: StepCursor? = previous.cursor

  /** A step a tool call's answer already described, so the cursor moving there needs no briefing of its own. */
  fun markBriefed(cursor: StepCursor?) {
    briefedCursor = cursor
  }

  fun observe(next: SessionSnapshot): Briefing? {
    val before = previous
    previous = next
    val arrived = newAgentTurn(before = before, after = next)
    if (arrived != null) {
      briefedCursor = next.cursor
      val walkthrough = arrived.walkthrough
      return if (walkthrough != null) {
        Briefing.Spoken(VoiceBrief.walkthroughArrived(walkthrough = walkthrough, snapshot = next))
      } else {
        Briefing.Spoken(VoiceBrief.answerArrived(arrived.text))
      }
    }
    val hasMoved = next.cursor != null && next.cursor != briefedCursor
    if (!hasMoved) {
      return null
    }
    briefedCursor = next.cursor
    return VoiceBrief.stepShown(next)?.let { Briefing.Quiet(it) }
  }
}

/** The newest agent turn in [after] that was not in [before], if any: an answer that just arrived. */
internal fun newAgentTurn(
  before: SessionSnapshot,
  after: SessionSnapshot
): ChatTurn? {
  val known = before.turns.map { it.id }.toSet()
  return after.turns.lastOrNull { it.role == Role.AGENT && it.id !in known }
}
