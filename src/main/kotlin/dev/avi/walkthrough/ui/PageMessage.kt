package dev.avi.walkthrough.ui

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.AgentChoice
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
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
  /** Reads one message a page sent; null for anything malformed or unknown. */
  fun parse(json: String): PageMessage? {
    val message =
      try {
        JsonParser.parseString(json)
      } catch (_: JsonParseException) {
        return null
      }
    if (message !is JsonObject) {
      return null
    }
    val type = message.text("type") ?: return null
    return parsers[type]?.invoke(message)
  }

  private val parsers: Map<String, (JsonObject) -> PageMessage?> =
    mapOf(
      "ask" to { message -> message.text("text")?.let { PageMessage.Ask(it) } },
      "stepReply" to { message -> message.text("text")?.let { PageMessage.StepReply(it) } },
      "goTo" to ::parseGoTo,
      "setTarget" to { message ->
        ReplyTarget.entries.firstOrNull { it.name == message.text("target") }?.let { PageMessage.SetTarget(it) }
      },
      "setModel" to ::parseSetModel,
      "setEffort" to { message -> message.text("effort")?.let { PageMessage.SetEffort(Effort.byId(it)) } },
      "cursor" to { message -> message.text("cursor")?.let { PageMessage.SetCursor(it) } },
      "openRecent" to { message -> message.text("id")?.let { PageMessage.OpenRecent(ChatId(it)) } },
      "deleteRecent" to { message -> message.text("id")?.let { PageMessage.DeleteRecent(ChatId(it)) } },
      "clearRecents" to { _ -> PageMessage.ClearRecents },
      "tooltip" to ::parseTooltip,
      "narrationFocus" to { message -> message.int("sentence")?.let { PageMessage.NarrationFocus(it) } },
      "openLink" to { message -> message.text("url")?.let { PageMessage.OpenLink(it) } },
      "height" to { message -> message.int("px")?.let { PageMessage.Height(it) } },
      "next" to { _ -> PageMessage.Next },
      "previous" to { _ -> PageMessage.Previous },
      "cancel" to { _ -> PageMessage.Cancel },
      "reset" to { _ -> PageMessage.Reset },
      "mic" to { _ -> PageMessage.Mic },
      "narrate" to { _ -> PageMessage.Narrate }
    )

  private fun parseSetModel(message: JsonObject): PageMessage? {
    val agent = message.text("agent") ?: return null
    val model = message.text("model") ?: return null
    val isKnown = agent == AgentKind.AUTO_ID || AgentKind.byId(agent) != null
    return if (isKnown) {
      PageMessage.SetModel(AgentChoice.byId(agent), ModelId.ofOrNull(model))
    } else {
      null
    }
  }

  private fun parseTooltip(message: JsonObject): PageMessage? {
    val text = message.text("text") ?: return null
    val anchor = Rectangle(message.int("x") ?: 0, message.int("y") ?: 0, message.int("w") ?: 0, message.int("h") ?: 0)
    return PageMessage.Tooltip(text, anchor)
  }

  private fun parseGoTo(message: JsonObject): PageMessage? {
    val turn = message.int("turn") ?: return null
    val step = message.int("stepIndex") ?: return null
    val isValid = step >= 0
    return if (isValid) {
      PageMessage.GoTo(StepCursor(TurnId(turn), step))
    } else {
      null
    }
  }

  private fun JsonObject.text(name: String): String? = primitive(get(name))?.takeIf { it.isString }?.asString

  private fun JsonObject.int(name: String): Int? {
    val value = primitive(get(name))?.takeIf { it.isNumber } ?: return null
    val number = value.asDouble
    val isWhole = number == Math.floor(number) && number in Int.MIN_VALUE.toDouble()..Int.MAX_VALUE.toDouble()
    return if (isWhole) {
      number.toInt()
    } else {
      null
    }
  }

  private fun primitive(element: JsonElement?) = element?.takeIf { it.isJsonPrimitive }?.asJsonPrimitive
}
