package dev.avi.walkthrough.agent

import com.google.gson.JsonObject
import dev.avi.walkthrough.model.Walkthrough

/** An agent answer split into the prose to show in the chat and the walkthrough it carried, if any. */
internal data class ParsedAnswer(
  val prose: String,
  val walkthrough: Walkthrough?
)

/** Reads the `walkthrough` block [WalkthroughPrompt] asks for, dropping the steps that do not validate. */
internal object WalkthroughParser {
  private val EXCESS_BLANK_LINES = Regex("""\n{3,}""")
  private val UNTAGGED = setOf("", "json", "jsonc")
  private val OBJECT_OPENER = charArrayOf('{')

  fun parse(agentText: String): ParsedAnswer {
    val lines = FencedBlocks.lines(agentText)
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

  private fun findBlock(lines: List<String>): FencedBlock? {
    val blocks = FencedBlocks.find(lines)
    val tagged = blocks.lastOrNull { it.tag.equals(WalkthroughPrompt.BLOCK_TAG, ignoreCase = true) }
    return tagged ?: blocks.lastOrNull { it.tag.lowercase() in UNTAGGED && "\"steps\"" in it.content }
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
    val lastFence = (lines.size - 1 downTo after).firstOrNull { FencedBlocks.OPENING_FENCE.matches(lines[it]) }
    val contentEnd = lastFence ?: lines.size
    val content = lines.subList(after, contentEnd).joinToString("\n")
    return block.copy(endLine = lastFence?.plus(1) ?: lines.size, content = content)
  }

  private fun parseJson(content: String): JsonObject? = LenientJson.firstValue(content, OBJECT_OPENER) as? JsonObject
}
