package dev.avi.walkthrough.recents

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.model.AreaName
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep

/** A chat's turns as JSON text, so the history can be stored in one string field. */
internal object RecentCodec {
  fun encode(turns: List<ChatTurn>): String =
    JsonArray()
      .apply { turns.forEach { add(turnJson(it)) } }
      .toString()

  /** Null when the text is not something [encode] wrote. */
  fun decode(json: String): List<ChatTurn>? =
    runCatching { JsonParser.parseString(json).asJsonArray.map { turn(it.asJsonObject) } }.getOrNull()

  private fun turnJson(turn: ChatTurn) =
    JsonObject().apply {
      addProperty("id", turn.id.value)
      addProperty("role", turn.role.name)
      addProperty("text", turn.text)
      turn.walkthrough?.let { add("walkthrough", walkthroughJson(it)) }
    }

  private fun walkthroughJson(walkthrough: Walkthrough) =
    JsonObject().apply {
      addProperty("title", walkthrough.title)
      addProperty("summary", walkthrough.summary)
      add("steps", JsonArray().apply { walkthrough.steps.forEach { add(stepJson(it)) } })
    }

  private fun stepJson(step: WalkthroughStep) =
    JsonObject().apply {
      addProperty("file", step.file.value)
      addProperty("start", step.lines.start)
      addProperty("end", step.lines.end)
      addProperty("title", step.title)
      addProperty("explanation", step.explanation)
      step.mermaid?.let { addProperty("mermaid", it) }
      addProperty("narration", step.narration)
      add("focus", JsonArray().apply { step.focus.forEach { add(rangeJson(it)) } })
      step.area?.let { addProperty("area", it.value) }
    }

  private fun rangeJson(range: LineRange) =
    JsonObject().apply {
      addProperty("start", range.start)
      addProperty("end", range.end)
    }

  private fun turn(json: JsonObject) =
    ChatTurn(
      id = TurnId(json.get("id").asInt),
      role = Role.valueOf(json.get("role").asString),
      text = json.get("text").asString,
      walkthrough = json.get("walkthrough")?.asJsonObject?.let(::walkthrough)
    )

  private fun walkthrough(json: JsonObject) =
    Walkthrough(
      title = json.get("title").asString,
      summary = json.get("summary").asString,
      steps = json.get("steps").asJsonArray.map { step(it.asJsonObject) }
    )

  private fun step(json: JsonObject): WalkthroughStep {
    val file = ProjectPath(json.get("file").asString)
    return WalkthroughStep(
      file = file,
      lines = LineRange(json.get("start").asInt, json.get("end").asInt),
      title = json.get("title").asString,
      explanation = json.get("explanation").asString,
      mermaid = json.get("mermaid")?.asString,
      narration = json.get("narration").asString,
      area = AreaName.ofOrNull(json.get("area")?.asString) ?: AreaName.inferred(file),
      focus =
        json
          .get(
            "focus"
          )?.asJsonArray
          ?.map { LineRange(it.asJsonObject.get("start").asInt, it.asJsonObject.get("end").asInt) }
          .orEmpty()
    )
  }
}
