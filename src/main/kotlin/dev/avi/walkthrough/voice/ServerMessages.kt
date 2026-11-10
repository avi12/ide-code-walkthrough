package dev.avi.walkthrough.voice

import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import java.util.Base64

/** One function call out of a server `toolCall`; [args] is the JSON object Gemini filled in. */
internal data class FunctionCall(
  val id: ToolCallId,
  val name: String,
  val args: JsonObject
)

/** What one server message means, in the order the reference client reports it. */
internal sealed interface ServerEvent {
  data object SetupComplete : ServerEvent

  /** 16-bit little-endian PCM at [LiveDefaults.SPEAKER_SAMPLE_RATE]. */
  class Audio(
    val bytes: ByteArray
  ) : ServerEvent

  data object Interrupted : ServerEvent

  data class UserText(
    val text: String
  ) : ServerEvent

  data class ModelText(
    val text: String
  ) : ServerEvent

  data object TurnComplete : ServerEvent

  data class ToolCall(
    val calls: List<FunctionCall>
  ) : ServerEvent

  data class ToolCallCancellation(
    val ids: List<ToolCallId>
  ) : ServerEvent

  data class Resumable(
    val handle: ResumeHandle
  ) : ServerEvent

  data object GoAway : ServerEvent
}

/** Reads the server messages as the reference client's `parseServerMessage` does. Pure. */
internal object ServerMessages {
  /** The events in one server message; empty for anything that is not JSON or does not match the schema. */
  fun parse(text: String): List<ServerEvent> {
    val message =
      try {
        JsonParser.parseString(text)
      } catch (_: JsonParseException) {
        return emptyList()
      }
    if (message !is JsonObject) {
      return emptyList()
    }
    return try {
      events(message)
    } catch (_: IllegalArgumentException) {
      emptyList()
    }
  }

  private fun events(message: JsonObject): List<ServerEvent> {
    val events = mutableListOf<ServerEvent>()
    message.optObject("setupComplete")?.let { events += ServerEvent.SetupComplete }
    message.optObject("serverContent")?.let { events += contentEvents(it) }
    message.optObject("toolCall")?.let { events += ServerEvent.ToolCall(functionCalls(it)) }
    message.optObject("toolCallCancellation")?.let { cancellation ->
      val ids = cancellation.optList("ids").map { ToolCallId(string(it)) }
      events += ServerEvent.ToolCallCancellation(ids)
    }
    message.optObject("sessionResumptionUpdate")?.let { update ->
      val handle = update.optString("newHandle")
      val isResumable = update.optBoolean("resumable") == true && !handle.isNullOrEmpty()
      if (isResumable && handle != null) {
        events += ServerEvent.Resumable(ResumeHandle(handle))
      }
    }
    message.optObject("goAway")?.let { events += ServerEvent.GoAway }
    return events
  }

  private fun contentEvents(content: JsonObject): List<ServerEvent> {
    val events = mutableListOf<ServerEvent>()
    if (content.optBoolean("interrupted") == true) {
      events += ServerEvent.Interrupted
    }
    val parts = content.optObject("modelTurn")?.optList("parts").orEmpty()
    parts.map(::objectOf).forEach { part ->
      val inline = part.optObject("inlineData") ?: return@forEach
      val data = requireNotNull(inline.optString("data")) { "inlineData has no data" }
      events += ServerEvent.Audio(Base64.getDecoder().decode(data))
    }
    content.optObject("inputTranscription")?.optString("text")?.takeIf { it.isNotEmpty() }?.let {
      events += ServerEvent.UserText(it)
    }
    content.optObject("outputTranscription")?.optString("text")?.takeIf { it.isNotEmpty() }?.let {
      events += ServerEvent.ModelText(it)
    }
    if (content.optBoolean("turnComplete") == true) {
      events += ServerEvent.TurnComplete
    }
    return events
  }

  private fun functionCalls(toolCall: JsonObject) =
    toolCall.optList("functionCalls").map(::objectOf).map { call ->
      FunctionCall(
        id = ToolCallId(call.optString("id").orEmpty()),
        name = requireNotNull(call.optString("name")) { "A function call has no name" },
        args = call.optObject("args") ?: JsonObject()
      )
    }
}

/** A field that is absent or JSON null; any other type than expected makes the whole message malformed. */
private fun JsonObject.field(name: String): JsonElement? = get(name)?.takeUnless { it.isJsonNull }

private fun JsonObject.optObject(name: String): JsonObject? = field(name)?.let(::objectOf)

private fun JsonObject.optArray(name: String): JsonArray? =
  field(name)?.let {
    require(it.isJsonArray) { "$name is not an array" }
    it.asJsonArray
  }

private fun JsonObject.optList(name: String): List<JsonElement> = optArray(name)?.toList().orEmpty()

private fun JsonObject.optString(name: String): String? = field(name)?.let(::string)

private fun JsonObject.optBoolean(name: String): Boolean? =
  field(name)?.let {
    val isBoolean = it.isJsonPrimitive && it.asJsonPrimitive.isBoolean
    require(isBoolean) { "$name is not a boolean" }
    it.asBoolean
  }

private fun objectOf(element: JsonElement): JsonObject {
  require(element.isJsonObject) { "Expected an object" }
  return element.asJsonObject
}

private fun string(element: JsonElement): String {
  val isString = element.isJsonPrimitive && element.asJsonPrimitive.isString
  require(isString) { "Expected a string" }
  return element.asString
}
