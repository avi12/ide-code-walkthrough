package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** `gemini --output-format stream-json` (init, message, tool_use, tool_result, error, result). */
internal class GeminiStreamParser(
  private val activity: ToolActivity
) : StreamParser {
  override fun parse(line: String): List<StreamSignal> {
    val json = JsonLines.objectOrNull(line) ?: return emptyList()
    return when (json.string("type")) {
      "init" -> listOfNotNull(json.session("session_id"))
      "message" -> message(json)
      "tool_use" -> activity.toolCall(json.string("tool_name").orEmpty(), json.child("parameters"), TOOLS)
      "error" -> json.string("message")?.let { listOf(StreamSignal.Warning(it)) }.orEmpty()
      "result" -> result(json)
      else -> emptyList()
    }
  }

  private fun message(json: JsonObject): List<StreamSignal> {
    val isAssistant = json.string("role") == "assistant"
    val content = json.string("content")
    if (!isAssistant || content == null) {
      return emptyList()
    }
    val isDelta = json.boolean("delta") == true
    val signal =
      if (isDelta) {
        StreamSignal.TextDelta(content)
      } else {
        StreamSignal.TextBlock(content)
      }
    return listOf(signal)
  }

  private fun result(json: JsonObject): List<StreamSignal> {
    val isSuccess = json.string("status") == "success"
    if (isSuccess) {
      return listOf(StreamSignal.Result(null))
    }
    val message = json.child("error")?.string("message") ?: "Gemini CLI reported an error"
    return listOf(StreamSignal.Failure(message))
  }

  private companion object {
    val TOOLS =
      mapOf(
        "read_file" to ToolUse(ToolAction.READ, "file_path", "absolute_path"),
        "read_many_files" to ToolUse(ToolAction.READ),
        "search_file_content" to ToolUse(ToolAction.SEARCH, "pattern"),
        "grep_search" to ToolUse(ToolAction.SEARCH, "pattern"),
        "grep" to ToolUse(ToolAction.SEARCH, "pattern"),
        "glob" to ToolUse(ToolAction.LIST, "pattern"),
        "list_directory" to ToolUse(ToolAction.LIST, "dir_path", "path"),
        "ls" to ToolUse(ToolAction.LIST, "dir_path", "path")
      )
  }
}
