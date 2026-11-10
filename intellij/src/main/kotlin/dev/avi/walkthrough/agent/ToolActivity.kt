package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** What a CLI tool call does, as far as the progress row cares. */
internal enum class ToolAction { READ, SEARCH, LIST, RUN }

/** One CLI's name for a tool: what it does, and the input members that may hold its target, in order. */
internal data class ToolUse(
  val action: ToolAction,
  val targetNames: List<String>
) {
  constructor(action: ToolAction, vararg targetNames: String) : this(action, targetNames.toList())
}

/** Short progress lines for the agent's tool calls, with paths shown relative to the project. */
internal class ToolActivity(
  projectRoot: String
) {
  private val root = normalize(projectRoot).trimEnd('/')

  /** The signals for a tool call: it ends the current message and shows a progress line. */
  fun toolCall(
    tool: String,
    input: JsonObject?,
    vocabulary: Map<String, ToolUse>
  ): List<StreamSignal> = listOf(StreamSignal.BlockEnd, StreamSignal.Progress(describe(tool, input, vocabulary)))

  fun describe(
    tool: String,
    input: JsonObject?,
    vocabulary: Map<String, ToolUse>
  ): String {
    val use = vocabulary[tool] ?: return using(tool)
    val target = use.targetNames.firstNotNullOfOrNull { input?.string(it) }
    return when (use.action) {
      ToolAction.READ -> reading(target)
      ToolAction.SEARCH -> searching(target)
      ToolAction.LIST -> listing(target)
      ToolAction.RUN -> running(target.orEmpty())
    }
  }

  fun reading(path: String?) = path?.let { "Reading ${relative(it)}" } ?: "Reading a file"

  fun searching(pattern: String?) = pattern?.let { "Searching for ${shorten(it)}" } ?: "Searching"

  fun listing(target: String?) = target?.let { "Listing ${shorten(relative(it))}" } ?: "Listing files"

  fun running(command: String) = "Running ${shorten(command.trim())}"

  fun using(tool: String) = "Using $tool"

  fun relative(path: String): String {
    val normalized = normalize(path)
    val prefix = "$root/"
    val isInsideRoot = root.isNotEmpty() && normalized.startsWith(prefix, ignoreCase = true)
    val isRoot = normalized.equals(root, ignoreCase = true)
    return when {
      isInsideRoot -> normalized.substring(prefix.length)
      isRoot -> "the project"
      else -> normalized
    }
  }

  private fun normalize(path: String) = path.trim().replace('\\', '/')

  private fun shorten(text: String): String {
    val singleLine = text.lineSequence().firstOrNull().orEmpty()
    val isLong = singleLine.length > MAX_LENGTH || singleLine.length < text.length
    return if (isLong) {
      singleLine.take(MAX_LENGTH).trimEnd() + "…"
    } else {
      singleLine
    }
  }

  private companion object {
    const val MAX_LENGTH = 80
  }
}
