package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** `opencode run --format json`; there is no final result line, the process exit ends the run. */
internal class OpencodeStreamParser(
  private val activity: ToolActivity
) : StreamParser {
  override fun parse(line: String): List<StreamSignal> {
    val json = JsonLines.objectOrNull(line) ?: return emptyList()
    val session = json.session("sessionID")
    val part = json.child("part") ?: JsonObject()
    val signals =
      when (json.string("type")) {
        "tool_use" -> activity.toolCall(part.string("tool").orEmpty(), part.child("state")?.child("input"), TOOLS)
        "text" -> part.string("text")?.let { listOf(StreamSignal.TextBlock(it)) }.orEmpty()
        "error" -> listOf(StreamSignal.Failure(errorMessage(json)))
        else -> emptyList()
      }
    return listOfNotNull(session) + signals
  }

  private fun errorMessage(json: JsonObject): String {
    val error = json.child("error")
    return error?.child("data")?.string("message") ?: error?.string("name") ?: "opencode reported an error"
  }

  private companion object {
    val TOOLS =
      mapOf(
        "read" to ToolUse(ToolAction.READ, "filePath"),
        "grep" to ToolUse(ToolAction.SEARCH, "pattern"),
        "glob" to ToolUse(ToolAction.LIST, "pattern"),
        "list" to ToolUse(ToolAction.LIST, "path"),
        "bash" to ToolUse(ToolAction.RUN, "command")
      )
  }
}
