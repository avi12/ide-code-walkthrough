package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId

/** What one line of a CLI's JSON stream means, before it becomes an [AgentEvent]. */
internal sealed interface StreamSignal {
  data class Session(
    val id: SessionId
  ) : StreamSignal

  data class Progress(
    val text: String
  ) : StreamSignal

  /** A piece of an assistant message that is still streaming. */
  data class TextDelta(
    val text: String
  ) : StreamSignal

  /** A whole assistant message that was not streamed piece by piece. */
  data class TextBlock(
    val text: String
  ) : StreamSignal

  /** The streamed message is complete; the next text starts a new message. */
  data object BlockEnd : StreamSignal

  /** The run succeeded; [text] is the CLI's own final answer when it reports one. */
  data class Result(
    val text: String?
  ) : StreamSignal

  /** A problem the CLI may recover from; reported only if the process then fails. */
  data class Warning(
    val message: String
  ) : StreamSignal

  /** The run failed for good. */
  data class Failure(
    val message: String
  ) : StreamSignal
}

/** Reads one line of a CLI's stdout. Implementations keep only the state their format needs. */
internal fun interface StreamParser {
  fun parse(line: String): List<StreamSignal>
}

/** How the CLI process ended. */
internal sealed interface ProcessEnd {
  data class Exited(
    val code: Int,
    val stderrTail: String
  ) : ProcessEnd

  data object Cancelled : ProcessEnd

  data class LaunchFailed(
    val message: String
  ) : ProcessEnd
}

/**
 * Turns a run's signals into [AgentEvent]s: one SessionStarted per id, streamed text with message breaks,
 * and exactly one Finished or Failed, whichever comes first of a result line, a failure line or the process end.
 */
internal class RunTranscript {
  private val text = StringBuilder()
  private val lastBlock = StringBuilder()
  private var isBlockOpen = false
  private var sessionId: SessionId? = null
  private var lastWarning: String? = null
  private var isEnded = false

  fun accept(signal: StreamSignal): List<AgentEvent> {
    if (isEnded) {
      return emptyList()
    }
    return when (signal) {
      is StreamSignal.Session -> {
        session(signal.id)
      }

      is StreamSignal.Progress -> {
        listOf(AgentEvent.Progress(signal.text))
      }

      is StreamSignal.TextDelta -> {
        appendDelta(signal.text)
      }

      is StreamSignal.TextBlock -> {
        appendBlock(signal.text)
      }

      StreamSignal.BlockEnd -> {
        isBlockOpen = false
        emptyList()
      }

      is StreamSignal.Result -> {
        listOf(finished(signal.text))
      }

      is StreamSignal.Warning -> {
        lastWarning = signal.message
        listOf(AgentEvent.Progress(signal.message))
      }

      is StreamSignal.Failure -> {
        listOf(failed(signal.message))
      }
    }
  }

  fun end(end: ProcessEnd): List<AgentEvent> {
    if (isEnded) {
      return emptyList()
    }
    val event =
      when (end) {
        ProcessEnd.Cancelled -> failed(CANCELLED)
        is ProcessEnd.LaunchFailed -> failed(end.message)
        is ProcessEnd.Exited -> exited(end)
      }
    return listOf(event)
  }

  private fun exited(end: ProcessEnd.Exited): AgentEvent {
    val isSuccess = end.code == 0
    if (isSuccess) {
      return finished(null)
    }
    val reason =
      lastWarning ?: end.stderrTail
        .trim()
        .takeLast(MAX_ERROR_LENGTH)
        .ifBlank { null }
    return failed(reason ?: "The agent exited with code ${end.code}")
  }

  private fun session(id: SessionId): List<AgentEvent> {
    if (id == sessionId) {
      return emptyList()
    }
    sessionId = id
    return listOf(AgentEvent.SessionStarted(id))
  }

  private fun appendDelta(delta: String): List<AgentEvent> {
    if (delta.isEmpty()) {
      return emptyList()
    }
    val events = mutableListOf<AgentEvent>()
    if (!isBlockOpen) {
      events += startBlock()
      isBlockOpen = true
    }
    text.append(delta)
    lastBlock.append(delta)
    events += AgentEvent.TextDelta(delta)
    return events
  }

  private fun appendBlock(block: String): List<AgentEvent> {
    if (block.isBlank()) {
      return emptyList()
    }
    val events = startBlock()
    text.append(block)
    lastBlock.append(block)
    isBlockOpen = false
    return events + AgentEvent.TextDelta(block)
  }

  private fun startBlock(): List<AgentEvent> {
    lastBlock.setLength(0)
    if (text.isEmpty()) {
      return emptyList()
    }
    text.append(BLOCK_BREAK)
    return listOf(AgentEvent.TextDelta(BLOCK_BREAK))
  }

  private fun finished(reported: String?): AgentEvent {
    isEnded = true
    val answer = finalAnswer(reported)
    if (answer.isBlank()) {
      return AgentEvent.Failed(lastWarning ?: "The agent returned no answer")
    }
    return AgentEvent.Finished(answer, sessionId)
  }

  /** The last message is the answer; earlier ones are narration such as "Let me read X", unless they hold the block. */
  private fun finalAnswer(reported: String?): String {
    val candidate = reported?.takeIf { it.isNotBlank() } ?: lastBlock.toString()
    val full = text.toString()
    val isBlockOnlyInEarlierText = WALKTHROUGH_FENCE !in candidate && WALKTHROUGH_FENCE in full
    return if (isBlockOnlyInEarlierText) {
      full
    } else {
      candidate
    }
  }

  private fun failed(message: String): AgentEvent {
    isEnded = true
    return AgentEvent.Failed(message)
  }

  companion object {
    const val CANCELLED = "Cancelled"
    private const val BLOCK_BREAK = "\n\n"
    private const val MAX_ERROR_LENGTH = 400
    private const val WALKTHROUGH_FENCE = "```walkthrough"
  }
}
