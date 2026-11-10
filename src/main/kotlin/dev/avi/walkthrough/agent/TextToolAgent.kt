package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId

/** What one message to a text-only chat service came back with. */
internal sealed interface ChatReply {
  /** [conversation] is the service's id for the chat this message started, when it names one. */
  data class Answered(
    val text: String,
    val conversation: SessionId?
  ) : ChatReply

  data class Failed(
    val message: String
  ) : ChatReply
}

/** Sends one self-contained message to a chat service and waits for the whole reply. */
internal fun interface ChatTransport {
  fun ask(prompt: String): ChatReply
}

/**
 * Answers one request through a chat service that cannot read files, by running [ToolLoop] against it with
 * [tools]. Model-agnostic: anything behind a [ChatTransport] works. Events go through [RunTranscript], so a run
 * ends with exactly one Finished or Failed.
 */
internal class TextToolAgent(
  private val serviceName: String,
  private val transport: ChatTransport,
  private val tools: (ToolCall) -> ToolResult,
  private val isCancelled: () -> Boolean,
  private val maxRounds: Int = ToolLoop.DEFAULT_MAX_ROUNDS
) {
  fun run(
    task: String,
    session: SessionId?,
    emit: (List<AgentEvent>) -> Unit
  ) {
    val transcript = RunTranscript()
    val signal = { next: StreamSignal -> emit(transcript.accept(next)) }
    val loop = ToolLoop(task = task, maxRounds = maxRounds)
    var isSessionKnown = session != null
    session?.let { signal(StreamSignal.Session(it)) }
    while (true) {
      if (isCancelled()) {
        emit(transcript.end(ProcessEnd.Cancelled))
        return
      }
      signal(StreamSignal.Progress("Asking $serviceName (message ${loop.round} of $maxRounds)"))
      val reply = transport.ask(loop.prompt())
      if (isCancelled()) {
        emit(transcript.end(ProcessEnd.Cancelled))
        return
      }
      val answered =
        when (reply) {
          is ChatReply.Failed -> {
            signal(StreamSignal.Failure(reply.message))
            return
          }

          is ChatReply.Answered -> {
            reply
          }
        }
      val newSession = answered.conversation?.takeUnless { isSessionKnown }
      if (newSession != null) {
        isSessionKnown = true
        signal(StreamSignal.Session(newSession))
      }
      val isDone = step(loop = loop, reply = answered.text, signal = signal)
      if (isDone) {
        return
      }
    }
  }

  /** Handles one reply; true when the run has ended. */
  private fun step(
    loop: ToolLoop,
    reply: String,
    signal: (StreamSignal) -> Unit
  ): Boolean =
    when (val step = loop.read(reply)) {
      is LoopStep.Answer -> {
        signal(StreamSignal.Result(step.text))
        true
      }

      LoopStep.OutOfRounds -> {
        signal(StreamSignal.Failure("$serviceName still asked for files after $maxRounds messages"))
        true
      }

      is LoopStep.Explore -> {
        if (step.prose.isNotBlank()) {
          signal(StreamSignal.TextBlock(step.prose))
        }
        val results =
          step.calls.map { call ->
            tools(call).also { signal(StreamSignal.Progress(it.progress)) }
          }
        loop.record(step, results)
        false
      }
    }
}
