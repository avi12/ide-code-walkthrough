package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.LineRange

/** What the loop does with a reply: run the tools it called, or end with its answer. */
internal sealed interface LoopStep {
  data class Explore(
    val calls: List<ToolCall>,
    val rejected: List<String>,
    val prose: String
  ) : LoopStep

  data class Answer(
    val text: String
  ) : LoopStep

  /** The model still called tools on its last reply. */
  data object OutOfRounds : LoopStep
}

/**
 * The read-only tool loop for a chat model that only sees text, as a pure state machine: [prompt] is the next
 * message, [read] classifies the reply, [record] adds the tool results. Every message is self-contained (the
 * task, then all exploration so far), so it works with any chat service, whether it keeps context between
 * messages or not; when the whole would pass [maxPromptLength], the oldest results are left out first.
 */
internal class ToolLoop(
  private val task: String,
  private val maxRounds: Int = DEFAULT_MAX_ROUNDS,
  private val maxPromptLength: Int = DEFAULT_MAX_PROMPT_LENGTH
) {
  init {
    require(maxRounds >= 2) { "A tool loop needs a round to explore and one to answer" }
  }

  private data class Round(
    val request: String,
    val results: String
  )

  private val rounds = mutableListOf<Round>()

  /** 1-based number of the message [prompt] builds. */
  val round
    get() = rounds.size + 1

  private val isLastRound
    get() = round >= maxRounds

  fun prompt(): String {
    val head = listOf(ToolProtocol.preamble(maxRounds), task)
    val tail = listOfNotNull(LAST_ROUND.takeIf { isLastRound })
    val fixedLength = (head + tail).sumOf { it.length + SEPARATOR.length }
    val exploration = exploration(maxPromptLength - fixedLength)
    return (head + listOfNotNull(exploration) + tail).joinToString(SEPARATOR)
  }

  fun read(reply: String): LoopStep =
    when (val request = ToolProtocol.read(reply)) {
      is ToolRequest.Answer -> {
        LoopStep.Answer(request.text)
      }

      is ToolRequest.Calls -> {
        if (isLastRound) {
          LoopStep.OutOfRounds
        } else {
          explore(request)
        }
      }
    }

  fun record(
    step: LoopStep.Explore,
    results: List<ToolResult>
  ) {
    val calls = results.joinToString(SEPARATOR) { "### ${label(it.call)}\n```text\n${it.text}\n```" }
    val rejected = step.rejected.joinToString("\n") { "- Not a valid call: $it" }
    val request = (results.map { label(it.call) } + step.rejected).joinToString(", ")
    val shown = listOf(calls, rejected).filter { it.isNotEmpty() }.joinToString(SEPARATOR)
    rounds += Round(request = request, results = shown)
  }

  private fun explore(request: ToolRequest.Calls): LoopStep {
    val isEmpty = request.calls.isEmpty() && request.rejected.isEmpty()
    if (isEmpty) {
      return LoopStep.Answer(request.prose)
    }
    return LoopStep.Explore(calls = request.calls, rejected = request.rejected, prose = request.prose)
  }

  /** The newest rounds in full, older ones by their calls only, so the prompt fits [room]. */
  private fun exploration(room: Int): String? {
    if (rounds.isEmpty()) {
      return null
    }
    val sections = rounds.mapIndexed { index, round -> section(index + 1, round) }.toMutableList()
    for (index in rounds.indices) {
      val isTooLong = sections.sumOf { it.length + SEPARATOR.length } + EXPLORATION_HEADER.length > room
      if (!isTooLong) {
        break
      }
      sections[index] = "## Round ${index + 1}: ${rounds[index].request}\n(Results left out to save space.)"
    }
    return EXPLORATION_HEADER + SEPARATOR + sections.joinToString(SEPARATOR)
  }

  private fun section(
    number: Int,
    round: Round
  ) = "## Round $number: ${round.request}\n${round.results}"

  private fun label(call: ToolCall): String =
    when (call) {
      is ToolCall.ListDirectory -> "list ${call.directory?.value ?: "."}"
      is ToolCall.ReadFile -> "read ${call.path.value}" + call.lines?.let(::lineLabel).orEmpty()
      is ToolCall.Search -> "grep ${call.pattern}" + call.glob?.let { " in $it" }.orEmpty()
    }

  private fun lineLabel(lines: LineRange): String {
    val isOpenEnded = lines.end == Int.MAX_VALUE
    return if (isOpenEnded) {
      " from line ${lines.start}"
    } else {
      " lines ${lines.start}-${lines.end}"
    }
  }

  companion object {
    const val DEFAULT_MAX_ROUNDS = 6
    const val DEFAULT_MAX_PROMPT_LENGTH = 60_000
    private const val SEPARATOR = "\n\n"
    private const val EXPLORATION_HEADER = "# What you have explored so far (results of your earlier tool calls)"
    private const val LAST_ROUND =
      "This is your last reply: the tools are no longer available. Answer now in the format above, " +
        "with no `${ToolProtocol.BLOCK_TAG}` block."
  }
}
