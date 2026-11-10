package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** `claude -p --output-format stream-json --verbose --include-partial-messages`. */
internal class ClaudeStreamParser(
  private val activity: ToolActivity
) : StreamParser {
  private var hasStreamedText = false

  override fun parse(line: String): List<StreamSignal> {
    val json = JsonLines.objectOrNull(line) ?: return emptyList()
    val isSubagent = json.string("parent_tool_use_id") != null
    if (isSubagent) {
      return emptyList()
    }
    return when (json.string("type")) {
      "system" -> system(json)
      "stream_event" -> streamEvent(json)
      "assistant" -> assistant(json)
      "result" -> result(json)
      else -> emptyList()
    }
  }

  private fun system(json: JsonObject): List<StreamSignal> {
    val isInit = json.string("subtype") == "init"
    val session = json.session("session_id")
    return if (isInit && session != null) {
      listOf(session)
    } else {
      emptyList()
    }
  }

  private fun streamEvent(json: JsonObject): List<StreamSignal> {
    val delta = json.child("event")?.child("delta") ?: return emptyList()
    val isText = delta.string("type") == "text_delta"
    val text = delta.string("text")
    if (!isText || text == null) {
      return emptyList()
    }
    hasStreamedText = true
    return listOf(StreamSignal.TextDelta(text))
  }

  private fun assistant(json: JsonObject): List<StreamSignal> {
    val blocks = json.child("message")?.list("content").orEmpty()
    return blocks.flatMap { block ->
      when (block.string("type")) {
        "text" -> listOf(textBlock(block.string("text").orEmpty()))
        "tool_use" -> activity.toolCall(block.string("name").orEmpty(), block.child("input"), TOOLS)
        else -> emptyList()
      }
    }
  }

  private fun textBlock(text: String): StreamSignal {
    if (hasStreamedText) {
      hasStreamedText = false
      return StreamSignal.BlockEnd
    }
    return StreamSignal.TextBlock(text)
  }

  private fun result(json: JsonObject): List<StreamSignal> {
    val session = json.session("session_id")
    val isError = json.boolean("is_error") == true || json.string("subtype") != "success"
    val text = json.string("result")
    val outcome =
      if (isError) {
        StreamSignal.Failure(text?.ifBlank { null } ?: json.string("subtype") ?: "Claude Code reported an error")
      } else {
        StreamSignal.Result(text)
      }
    return listOfNotNull(session, outcome)
  }

  private companion object {
    val TOOLS =
      mapOf(
        "Read" to ToolUse(ToolAction.READ, "file_path"),
        "Grep" to ToolUse(ToolAction.SEARCH, "pattern"),
        "Glob" to ToolUse(ToolAction.LIST, "pattern"),
        "LS" to ToolUse(ToolAction.LIST, "path")
      )
  }
}
