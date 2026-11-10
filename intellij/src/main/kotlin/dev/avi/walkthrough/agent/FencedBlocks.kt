package dev.avi.walkthrough.agent

import com.google.gson.JsonElement
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.google.gson.Strictness
import com.google.gson.stream.JsonReader
import java.io.StringReader

/** A fenced block: [firstLine] is the opening fence, [endLine] is exclusive and past the closing fence. */
internal data class FencedBlock(
  val tag: String,
  val firstLine: Int,
  val endLine: Int,
  val content: String
)

/** The fenced code blocks of a markdown answer, for reading the machine-readable blocks an agent was asked for. */
internal object FencedBlocks {
  val OPENING_FENCE = Regex("""^\s{0,3}(`{3,}|~{3,})\s*([\w-]*)[^`]*$""")

  fun find(lines: List<String>): List<FencedBlock> {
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

  fun lines(text: String): List<String> = text.replace("\r\n", "\n").lines()

  private fun closingLine(
    lines: List<String>,
    from: Int,
    fence: String
  ): Int? {
    val closing = Regex("""^\s{0,3}${fence.first()}{${fence.length},}\s*$""")
    return (from until lines.size).firstOrNull { closing.matches(lines[it]) }
  }
}

/** Lenient JSON: skips text before the first of [openers] and ignores anything after the first JSON value. */
internal object LenientJson {
  fun firstValue(
    content: String,
    openers: CharArray
  ): JsonElement? {
    val start = content.indexOfAny(openers)
    if (start < 0) {
      return null
    }
    val reader = JsonReader(StringReader(content.substring(start))).apply { strictness = Strictness.LENIENT }
    return try {
      JsonParser.parseReader(reader)
    } catch (ignored: JsonParseException) {
      null
    }
  }
}
