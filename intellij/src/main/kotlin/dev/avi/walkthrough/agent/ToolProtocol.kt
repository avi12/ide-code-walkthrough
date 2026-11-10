package dev.avi.walkthrough.agent

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult

/** A read-only request a chat model makes of the project through the text tool protocol. */
internal sealed interface ToolCall {
  /** [directory] null is the project root. */
  data class ListDirectory(
    val directory: ProjectPath?
  ) : ToolCall

  /** [lines] null is the start of the file. */
  data class ReadFile(
    val path: ProjectPath,
    val lines: LineRange?
  ) : ToolCall

  /** A regular expression over file contents; [glob] narrows the files, by name or by project path. */
  data class Search(
    val pattern: String,
    val glob: String?
  ) : ToolCall
}

/** What a reply asks for: the tools it called (with any it called wrongly), or its answer. */
internal sealed interface ToolRequest {
  data class Calls(
    val calls: List<ToolCall>,
    val rejected: List<String>,
    val prose: String
  ) : ToolRequest

  data class Answer(
    val text: String
  ) : ToolRequest
}

/**
 * The text tool protocol for a chat model that cannot read files itself (it only sees text): the model replies with
 * a fenced `tools` block of JSON calls, the plugin runs them, and the results come back in the next message.
 */
internal object ToolProtocol {
  const val BLOCK_TAG = "tools"

  private val ROOT_NAMES = setOf("", ".", "./")
  private val CALL_OPENERS = charArrayOf('[', '{')

  fun preamble(maxRounds: Int): String =
    """
    |## Your tools
    |You cannot open the project's files yourself, but this conversation can do it for you. To look at the project,
    |reply with ONLY one fenced code block tagged `$BLOCK_TAG` that holds a JSON array of calls, and nothing else.
    |The results come back in the next message. The calls:
    |
    |```$BLOCK_TAG
    |[
    |  {"tool": "list", "path": "."},
    |  {"tool": "read", "path": "src/app/Main.kt", "startLine": 1, "endLine": 200},
    |  {"tool": "grep", "pattern": "fun main", "glob": "*.kt"}
    |]
    |```
    |
    |- `list` shows a folder's files and subfolders; `.` is the project root.
    |- `read` shows a file's lines, each prefixed with its line number; `startLine` and `endLine` are optional.
    |- `grep` searches file contents with a regular expression; `glob` is optional and narrows the files.
    |- Paths are relative to the project root, with forward slashes.
    |- Ask for several calls at once: you have at most $maxRounds replies in all, including the answer.
    |- When you know enough, answer in the format below, with no `$BLOCK_TAG` block.
    """.trimMargin()

  /** A reply with a walkthrough block is an answer even if it also called tools; so is one with no `tools` block. */
  fun read(reply: String): ToolRequest {
    val lines = FencedBlocks.lines(reply)
    val blocks = FencedBlocks.find(lines)
    val isWalkthrough = blocks.any { it.tag.equals(WalkthroughPrompt.BLOCK_TAG, ignoreCase = true) }
    val toolBlocks = blocks.filter { it.tag.equals(BLOCK_TAG, ignoreCase = true) }
    if (isWalkthrough || toolBlocks.isEmpty()) {
      return ToolRequest.Answer(reply)
    }
    val entries = toolBlocks.flatMap { entries(it.content) }
    val schemaRejected = rejectedIndexes(entries)
    val parsed =
      entries.mapIndexed { index, entry ->
        entry to entry.takeIf { index !in schemaRejected }?.let { toCall(it.asJsonObject) }
      }
    val calls = parsed.mapNotNull { it.second }
    val rejected = parsed.filter { it.second == null }.map { it.first.toString() }
    val prose =
      lines
        .filterIndexed { index, _ -> toolBlocks.none { index in it.firstLine until it.endLine } }
        .joinToString("\n")
        .trim()
    return ToolRequest.Calls(calls = calls, rejected = rejected, prose = prose)
  }

  private fun entries(content: String): List<JsonElement> =
    when (val value = LenientJson.firstValue(content, CALL_OPENERS)) {
      is JsonArray -> value.toList()
      is JsonObject -> listOf(value)
      else -> emptyList()
    }

  /** The positions of the entries that break the schema; each reason is logged. */
  private fun rejectedIndexes(entries: List<JsonElement>): Set<Int> {
    val invalid = JsonSchemas.validate(SchemaName.TOOL_CALLS, JsonArray().apply { entries.forEach(::add) })
    if (invalid !is SchemaResult.Invalid) {
      return emptySet()
    }
    JsonSchemas.log("Tool call rejected", invalid)
    return invalid.errors.mapNotNull { it.indexUnder("") }.toSet()
  }

  private fun toCall(json: JsonObject): ToolCall? {
    val path = json.string("path")
    return when (json.string("tool")) {
      "list" -> listing(path)
      "read" -> path?.let(WalkthroughJson::projectPath)?.let { ToolCall.ReadFile(it, lineRange(json)) }
      "grep" -> json.string("pattern")?.let { ToolCall.Search(it, glob(json)) }
      else -> null
    }
  }

  /** The root for no path or `.`; null when the path is not one the project may show. */
  private fun listing(path: String?): ToolCall.ListDirectory? {
    val trimmed = path?.trim() ?: return ToolCall.ListDirectory(null)
    if (trimmed in ROOT_NAMES) {
      return ToolCall.ListDirectory(null)
    }
    return WalkthroughJson.projectPath(trimmed.trimEnd('/'))?.let { ToolCall.ListDirectory(it) }
  }

  private fun glob(json: JsonObject) = json.string("glob")?.trim()?.takeIf { it.isNotEmpty() }

  /** Null when neither end is given; an open end runs to the end of the file (the reader caps the length). */
  private fun lineRange(json: JsonObject): LineRange? {
    val start = json.get("startLine")?.asInt
    val end = json.get("endLine")?.asInt
    val isWholeFile = start == null && end == null
    if (isWholeFile) {
      return null
    }
    val first = (start ?: 1).coerceAtLeast(1)
    return LineRange(first, (end ?: Int.MAX_VALUE).coerceAtLeast(first))
  }
}
