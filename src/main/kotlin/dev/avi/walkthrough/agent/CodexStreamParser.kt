package dev.avi.walkthrough.agent

import com.google.gson.JsonObject

/** `codex exec --json` (and `codex exec resume --json`). */
internal class CodexStreamParser(
  private val activity: ToolActivity
) : StreamParser {
  override fun parse(line: String): List<StreamSignal> {
    val json = JsonLines.objectOrNull(line) ?: return emptyList()
    return when (json.string("type")) {
      "thread.started" -> listOfNotNull(json.session("thread_id"))
      "item.started" -> json.child("item")?.let { started(it) }.orEmpty()
      "item.completed" -> json.child("item")?.let { completed(it) }.orEmpty()
      "turn.completed" -> listOf(StreamSignal.Result(null))
      "turn.failed" -> listOf(StreamSignal.Failure(json.child("error")?.string("message") ?: "Codex turn failed"))
      "error" -> json.string("message")?.let { listOf(StreamSignal.Warning(it)) }.orEmpty()
      else -> emptyList()
    }
  }

  private fun started(item: JsonObject): List<StreamSignal> {
    val progress =
      when (item.string("type")) {
        "command_execution" -> item.string("command")?.let { activity.running(innerCommand(it)) }
        "mcp_tool_call" -> item.string("tool")?.let { activity.using(it) }
        "web_search" -> activity.searching(item.string("query"))
        else -> null
      }
    return listOfNotNull(progress?.let { StreamSignal.Progress(it) })
  }

  private fun completed(item: JsonObject): List<StreamSignal> {
    val isMessage = item.string("type") == "agent_message"
    val text = item.string("text")
    return if (isMessage && text != null) {
      listOf(StreamSignal.TextBlock(text))
    } else {
      emptyList()
    }
  }

  companion object {
    private val SHELL_WRAPPER = Regex("""\s-(?:Command|lc|c)\s+(.+)$""", RegexOption.DOT_MATCHES_ALL)

    /** `"C:\…\pwsh.exe" -Command 'Get-Content x'` or `/bin/zsh -lc 'rg x'` → the command the agent meant. */
    fun innerCommand(command: String): String {
      val inner =
        SHELL_WRAPPER
          .find(command)
          ?.groupValues
          ?.get(1)
          ?.trim() ?: return command
      val isQuoted = inner.length >= 2 && inner.first() == inner.last() && inner.first() in "'\""
      return if (isQuoted) {
        inner.substring(1, inner.length - 1)
      } else {
        inner
      }
    }
  }
}
