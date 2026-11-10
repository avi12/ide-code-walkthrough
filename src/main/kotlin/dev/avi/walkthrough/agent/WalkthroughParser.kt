package dev.avi.walkthrough.agent

import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.Strictness
import com.google.gson.stream.JsonReader
import dev.avi.walkthrough.model.Walkthrough
import java.io.StringReader

/** An agent answer split into the prose to show in the chat and the walkthrough it carried, if any. */
internal data class ParsedAnswer(
  val prose: String,
  val walkthrough: Walkthrough?
)

/** Reads the `walkthrough` block [WalkthroughPrompt] asks for, dropping the steps that do not validate. */
internal object WalkthroughParser {
  private val OPENING_FENCE = Regex("""^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)[^`]*$""")
  private val EXCESS_BLANK_LINES = Regex("""\n{3,}""")
  private val UNTAGGED = setOf("", "json", "jsonc")

  fun parse(agentText: String): ParsedAnswer {
    val lines = agentText.replace("\r\n", "\n").lines()
    val found = findBlock(lines) ?: return ParsedAnswer(agentText.trim(), null)
    val block = found.takeIf { parseJson(it.content) != null } ?: unfencedRemainder(lines, found)
    val walkthrough = parseJson(block.content)?.let { WalkthroughJson.toWalkthrough(it) }
    if (walkthrough == null) {
      return ParsedAnswer(agentText.trim(), null)
    }
    val remaining = lines.subList(0, block.firstLine) + lines.subList(block.endLine, lines.size)
    val prose = remaining.joinToString("\n").replace(EXCESS_BLANK_LINES, "\n\n").trim()
    return ParsedAnswer(prose, walkthrough)
  }

  /** A fenced block: [firstLine] is the opening fence, [endLine] is exclusive and past the closing fence. */
  private data class FencedBlock(
    val tag: String,
    val firstLine: Int,
    val endLine: Int,
    val content: String
  )

  private fun findBlock(lines: List<String>): FencedBlock? {
    val blocks = fencedBlocks(lines)
    val tagged = blocks.lastOrNull { it.tag.equals(WalkthroughPrompt.BLOCK_TAG, ignoreCase = true) }
    return tagged ?: blocks.lastOrNull { it.tag.lowercase() in UNTAGGED && "\"steps\"" in it.content }
  }

  private fun fencedBlocks(lines: List<String>): List<FencedBlock> {
    val blocks = mutableListOf<FencedBlock>()
    var index = 0
    while (index < lines.size) {
      val opening = OPENING_FENCE.find(lines[index])
      if (opening == null) {
        index++
        continue
      }
      val fence = opening.groupValues[1]
      val closing = closingLine(lines, from = index + 1, fence = fence)
      val contentEnd = closing ?: lines.size
      val content = lines.subList(index + 1, contentEnd).joinToString("\n")
      val endLine = closing?.plus(1) ?: lines.size
      blocks += FencedBlock(opening.groupValues[2], index, endLine, content)
      index = endLine
    }
    return blocks
  }

  private fun closingLine(
    lines: List<String>,
    from: Int,
    fence: String
  ): Int? {
    val closing = Regex("""^\s{0,3}${fence.first()}{${fence.length},}\s*$""")
    return (from until lines.size).firstOrNull { closing.matches(lines[it]) }
  }

  /**
   * When the block's own content is not JSON (a string held a raw line of backticks that looked like the
   * closing fence), the JSON may run on: read from the opening fence to the end and cut at the last fence.
   */
  private fun unfencedRemainder(
    lines: List<String>,
    block: FencedBlock
  ): FencedBlock {
    val after = block.firstLine + 1
    val lastFence = (lines.size - 1 downTo after).firstOrNull { OPENING_FENCE.matches(lines[it]) }
    val contentEnd = lastFence ?: lines.size
    val content = lines.subList(after, contentEnd).joinToString("\n")
    return block.copy(endLine = lastFence?.plus(1) ?: lines.size, content = content)
  }

  /** Lenient: skips text before the first brace and ignores anything after the first JSON value. */
  private fun parseJson(content: String): JsonObject? {
    val start = content.indexOf('{')
    if (start < 0) {
      return null
    }
    val reader = JsonReader(StringReader(content.substring(start))).apply { strictness = Strictness.LENIENT }
    return try {
      JsonParser.parseReader(reader) as? JsonObject
    } catch (ignored: JsonParseException) {
      null
    }
  }
}
