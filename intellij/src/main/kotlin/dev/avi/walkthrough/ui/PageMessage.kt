package dev.avi.walkthrough.ui

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.AgentChoice
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult
import java.awt.Rectangle

/** What a page (the chat or a step's explanation) asks the IDE to do. */
internal sealed interface PageMessage {
  /** The chat composer's text: a question, or a reply to PADE when that is the chosen target. */
  data class Ask(
    val text: String
  ) : PageMessage

  /** A reply typed under a step's explanation, about that step. */
  data class StepReply(
    val text: String
  ) : PageMessage

  data class GoTo(
    val cursor: StepCursor
  ) : PageMessage

  data class SetTarget(
    val target: ReplyTarget
  ) : PageMessage

  /** The model typed or picked in the chat header; blank goes back to the agent's default. */
  data class SetModel(
    val agent: AgentChoice,
    val model: ModelId?
  ) : PageMessage

  /** The effort picked in the chat; null goes back to the agent's default. */
  data class SetEffort(
    val effort: Effort?
  ) : PageMessage

  /** The cursor the page wants over what the pointer is on, as CSS names it (`pointer`, `text`, `default`). */
  data class SetCursor(
    val css: String
  ) : PageMessage

  /** A chat picked in the recents menu. */
  data class OpenRecent(
    val id: ChatId
  ) : PageMessage

  data class DeleteRecent(
    val id: ChatId
  ) : PageMessage

  data object ClearRecents : PageMessage

  /** The page's request to show (or, with blank [text], hide) a tooltip under the element at [anchor], in CSS pixels. */
  data class Tooltip(
    val text: String,
    val anchor: Rectangle
  ) : PageMessage

  /** The sentence of the narration being spoken, so its lines can light up; -1 when none is. */
  data class NarrationFocus(
    val sentence: Int
  ) : PageMessage

  data class OpenLink(
    val url: String
  ) : PageMessage

  /** The step page's content height in CSS pixels, so the editor block can match it. */
  data class Height(
    val pixels: Int
  ) : PageMessage

  data object Next : PageMessage

  data object Previous : PageMessage

  data object Cancel : PageMessage

  data object Reset : PageMessage

  data object Mic : PageMessage

  data object Narrate : PageMessage
}

internal object PageMessages {
  /** Reads one message a page sent; null (and a log line) for anything that breaks the schema or is unknown. */
  fun parse(json: String): PageMessage? {
    val invalid = JsonSchemas.validate(SchemaName.PAGE_MESSAGE, json) as? SchemaResult.Invalid
    if (invalid != null) {
      JsonSchemas.log("Page message", invalid)
      return null
    }
    val message = JsonParser.parseString(json).asJsonObject
    return parsers[message.get("type").asString]?.invoke(message)
  }

  /** The `type`s [parse] reads; the page-message schema's `type` enum lists the same set. */
  internal val knownTypes get() = parsers.keys

  private val parsers: Map<String, (JsonObject) -> PageMessage?> =
    mapOf(
      "ask" to { message -> PageMessage.Ask(message.text("text")) },
      "stepReply" to { message -> PageMessage.StepReply(message.text("text")) },
      "goTo" to ::parseGoTo,
      "setTarget" to { message ->
        ReplyTarget.entries.firstOrNull { it.name == message.text("target") }?.let { PageMessage.SetTarget(it) }
      },
      "setModel" to ::parseSetModel,
      "setEffort" to { message -> PageMessage.SetEffort(Effort.byId(message.text("effort"))) },
      "cursor" to { message -> PageMessage.SetCursor(message.text("cursor")) },
      "openRecent" to { message -> PageMessage.OpenRecent(ChatId(message.text("id"))) },
      "deleteRecent" to { message -> PageMessage.DeleteRecent(ChatId(message.text("id"))) },
      "clearRecents" to { _ -> PageMessage.ClearRecents },
      "tooltip" to ::parseTooltip,
      "narrationFocus" to { message -> PageMessage.NarrationFocus(message.get("sentence").asInt) },
      "openLink" to { message -> PageMessage.OpenLink(message.text("url")) },
      "height" to { message -> PageMessage.Height(message.get("px").asInt) },
      "next" to { _ -> PageMessage.Next },
      "previous" to { _ -> PageMessage.Previous },
      "cancel" to { _ -> PageMessage.Cancel },
      "reset" to { _ -> PageMessage.Reset },
      "mic" to { _ -> PageMessage.Mic },
      "narrate" to { _ -> PageMessage.Narrate }
    )

  private fun parseSetModel(message: JsonObject): PageMessage? {
    val agent = message.text("agent")
    val model = message.text("model")
    val isKnown = agent == AgentKind.AUTO_ID || AgentKind.byId(agent) != null
    return if (isKnown) {
      PageMessage.SetModel(AgentChoice.byId(agent), ModelId.ofOrNull(model))
    } else {
      null
    }
  }

  private fun parseTooltip(message: JsonObject): PageMessage {
    val anchor =
      Rectangle(
        message.whole("x") ?: 0,
        message.whole("y") ?: 0,
        message.whole("w") ?: 0,
        message.whole("h") ?: 0
      )
    return PageMessage.Tooltip(message.text("text"), anchor)
  }

  private fun parseGoTo(message: JsonObject) =
    PageMessage.GoTo(StepCursor(TurnId(message.get("turn").asInt), message.get("stepIndex").asInt))

  /** A string field the schema requires, so it is there. */
  private fun JsonObject.text(name: String): String = get(name).asString

  /** A whole number the schema allows to be absent or fractional (a page sends pixel boxes); null for either. */
  private fun JsonObject.whole(name: String): Int? {
    val number = get(name)?.asDouble ?: return null
    val isWhole = number == Math.floor(number) && number in Int.MIN_VALUE.toDouble()..Int.MAX_VALUE.toDouble()
    return if (isWhole) {
      number.toInt()
    } else {
      null
    }
  }
}
