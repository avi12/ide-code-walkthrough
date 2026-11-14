package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** `copilot --output-format json`; the session id arrives only on the closing `result` line. */
internal class CopilotStreamParser(
  private val activity: ToolActivity
) : StreamParser {
  private val streamedMessages = mutableSetOf<String>()

  override fun parse(line: String): List<StreamSignal> {
    val json = JsonLines.objectOrNull(line) ?: return emptyList()
    val data = json.child("data") ?: JsonObject()
    return when (json.string("type")) {
      "assistant.message_delta" -> delta(data)
      "assistant.message" -> message(data)
      "tool.execution_start" -> activity.toolCall(data.string("toolName").orEmpty(), data.child("arguments"), TOOLS)
      "session.error" -> data.string("message")?.let { listOf(StreamSignal.Warning(it)) }.orEmpty()
      "result" -> result(json)
      else -> emptyList()
    }
  }

  private fun delta(data: JsonObject): List<StreamSignal> {
    val text = data.string("deltaContent") ?: return emptyList()
    data.string("messageId")?.let { streamedMessages += it }
    return listOf(StreamSignal.TextDelta(text))
  }

  private fun message(data: JsonObject): List<StreamSignal> {
    val isAlreadyStreamed = data.string("messageId") in streamedMessages
    if (isAlreadyStreamed) {
      return listOf(StreamSignal.BlockEnd)
    }
    val content = data.string("content").orEmpty()
    return if (content.isBlank()) {
      emptyList()
    } else {
      listOf(StreamSignal.TextBlock(content))
    }
  }

  private fun result(json: JsonObject): List<StreamSignal> {
    val session = json.session("sessionId")
    val exitCode = json.get("exitCode")?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isNumber }?.asInt ?: 0
    val outcome =
      if (exitCode == 0) {
        StreamSignal.Result(null)
      } else {
        null
      }
    return listOfNotNull(session, outcome)
  }

  private companion object {
    val TOOLS =
      mapOf(
        "view" to ToolUse(ToolAction.READ, "path"),
        "grep" to ToolUse(ToolAction.SEARCH, "pattern"),
        "glob" to ToolUse(ToolAction.LIST, "pattern"),
        "powershell" to ToolUse(ToolAction.RUN, "command"),
        "bash" to ToolUse(ToolAction.RUN, "command")
      )
  }
}
