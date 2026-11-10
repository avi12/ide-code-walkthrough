package dev.avi.walkthrough.agent

import com.google.gson.JsonObject
import dev.avi.walkthrough.model.AreaName
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep

/** Validates the walkthrough JSON into the strong model types; a step that does not validate is dropped. */
internal object WalkthroughJson {
  private val ABSOLUTE_PATH = Regex("""^([A-Za-z]:)?/""")
  private val MERMAID_FENCE =
    Regex("""^\s*(```|~~~)\s*mermaid\s*\n(.*?)\n?\s*(```|~~~)\s*$""", RegexOption.DOT_MATCHES_ALL)

  private const val DEFAULT_TITLE = "Walkthrough"

  /** Null when no step validates. A missing title reads as "Walkthrough", a missing narration as the step title. */
  fun toWalkthrough(json: JsonObject): Walkthrough? {
    val steps =
      (json.get("steps")?.takeIf { it.isJsonArray }?.asJsonArray ?: return null)
        .mapNotNull { (it as? JsonObject)?.let(::toStep) }
    if (steps.isEmpty()) {
      return null
    }
    val title = json.text("title") ?: DEFAULT_TITLE
    return Walkthrough(title = title, summary = json.text("summary").orEmpty(), steps = steps)
  }

  private fun toStep(json: JsonObject): WalkthroughStep? {
    val file = json.text("file")?.let(::projectPath) ?: return null
    val lines = lineRange(json) ?: return null
    val title = json.text("title") ?: return null
    val explanation = json.text("explanation") ?: return null
    return WalkthroughStep(
      file = file,
      lines = lines,
      title = title,
      explanation = explanation,
      mermaid = json.text("mermaid")?.let(::unfenceMermaid),
      narration = json.text("narration") ?: title,
      area = AreaName.ofOrNull(json.text("area")) ?: AreaName.inferred(file),
      focus = focusRanges(json, lines)
    )
  }

  /** Forward slashes, no leading `./`; absolute paths and `..` segments are rejected. */
  internal fun projectPath(raw: String): ProjectPath? {
    val normalized = raw.trim().replace('\\', '/').removePrefix("./")
    val segments = normalized.split('/')
    val isEscaping = ".." in segments
    val isInvalid = normalized.isEmpty() || ABSOLUTE_PATH.containsMatchIn(normalized) || isEscaping
    return if (isInvalid) {
      null
    } else {
      ProjectPath(normalized)
    }
  }

  /** The `focus` ranges that lie inside the step's own [lines]; one outside it (or malformed) is dropped. */
  private fun focusRanges(
    json: JsonObject,
    lines: LineRange
  ): List<LineRange> =
    (json.get("focus")?.takeIf { it.isJsonArray }?.asJsonArray ?: return emptyList())
      .mapNotNull { (it as? JsonObject)?.let(::lineRange) }
      .filter { it.start >= lines.start && it.end <= lines.end }

  private fun lineRange(json: JsonObject): LineRange? {
    val start = json.wholeNumber("startLine") ?: return null
    val end = json.wholeNumber("endLine") ?: start
    val isValid = start >= 1 && end >= start
    return if (isValid) {
      LineRange(start, end)
    } else {
      null
    }
  }

  private fun unfenceMermaid(source: String): String? {
    val inner = MERMAID_FENCE.find(source)?.groupValues?.get(2) ?: source
    return inner.trim().ifEmpty { null }
  }

  private fun JsonObject.text(name: String): String? = string(name)?.trim()?.ifEmpty { null }
}
