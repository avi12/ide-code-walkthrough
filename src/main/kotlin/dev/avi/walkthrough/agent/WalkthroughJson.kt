package dev.avi.walkthrough.agent

import com.google.gson.JsonObject
import dev.avi.walkthrough.model.AreaName
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult

/** Validates the walkthrough JSON into the strong model types; a step that does not validate is dropped. */
internal object WalkthroughJson {
  private val ABSOLUTE_PATH = Regex("""^([A-Za-z]:)?/""")
  private val MERMAID_FENCE =
    Regex("""^\s*(```|~~~)\s*mermaid\s*\n(.*?)\n?\s*(```|~~~)\s*$""", RegexOption.DOT_MATCHES_ALL)

  private const val DEFAULT_TITLE = "Walkthrough"
  private const val STEPS_POINTER = "/steps"

  /**
   * Null when the block does not match the schema as a whole or no step survives. A step that breaks the schema, or
   * the rules the schema cannot say (a path out of the project, an end line before the start), is dropped and logged.
   * A missing title reads as "Walkthrough", a missing narration as the step title.
   */
  fun toWalkthrough(json: JsonObject): Walkthrough? {
    val invalid = JsonSchemas.validate(SchemaName.WALKTHROUGH, json) as? SchemaResult.Invalid
    val isBlockInvalid = invalid?.errors?.any { it.indexUnder(STEPS_POINTER) == null } == true
    if (invalid != null && isBlockInvalid) {
      JsonSchemas.log("Walkthrough block", invalid)
      return null
    }
    val steps =
      json
        .getAsJsonArray("steps")
        .mapIndexedNotNull { index, element ->
          val reasons = invalid?.reasonsFor(prefix = STEPS_POINTER, index = index).orEmpty()
          if (reasons.isNotEmpty()) {
            JsonSchemas.log("Walkthrough step $index dropped", reasons.joinToString("; "))
            return@mapIndexedNotNull null
          }
          when (val outcome = toStep(element.asJsonObject)) {
            is StepOutcome.Kept -> {
              outcome.step
            }

            is StepOutcome.Dropped -> {
              JsonSchemas.log("Walkthrough step $index dropped", outcome.reason)
              null
            }
          }
        }
    if (steps.isEmpty()) {
      return null
    }
    val title = json.text("title") ?: DEFAULT_TITLE
    return Walkthrough(title = title, summary = json.text("summary").orEmpty(), steps = steps)
  }

  private sealed interface StepOutcome {
    data class Kept(
      val step: WalkthroughStep
    ) : StepOutcome

    data class Dropped(
      val reason: String
    ) : StepOutcome
  }

  private fun toStep(json: JsonObject): StepOutcome {
    val rawFile = json.get("file").asString
    val file = projectPath(rawFile) ?: return StepOutcome.Dropped("/file: '$rawFile' is not a path inside the project")
    val lines = lineRange(json) ?: return StepOutcome.Dropped("/endLine: ends before the step starts")
    val title = json.text("title") ?: return StepOutcome.Dropped("/title: is blank")
    val explanation = json.text("explanation") ?: return StepOutcome.Dropped("/explanation: is blank")
    val step =
      WalkthroughStep(
        file = file,
        lines = lines,
        title = title,
        explanation = explanation,
        mermaid = json.text("mermaid")?.let(::unfenceMermaid),
        narration = json.text("narration") ?: title,
        area = AreaName.ofOrNull(json.text("area")) ?: AreaName.inferred(file),
        focus = focusRanges(json, lines)
      )
    return StepOutcome.Kept(step)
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

  /** The `focus` ranges that lie inside the step's own [lines]; one outside it (or ending before it starts) is dropped. */
  private fun focusRanges(
    json: JsonObject,
    lines: LineRange
  ): List<LineRange> =
    json
      .getAsJsonArray("focus")
      ?.toList()
      .orEmpty()
      .mapNotNull { lineRange(it.asJsonObject) }
      .filter { it.start >= lines.start && it.end <= lines.end }

  /** Null when the range ends before it starts; a missing `endLine` is the start line. */
  private fun lineRange(json: JsonObject): LineRange? {
    val start = json.get("startLine").asInt
    val end = json.get("endLine")?.asInt ?: start
    val isValid = end >= start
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
