package dev.avi.walkthrough.voice

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult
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
    val invalid = JsonSchemas.validate(SchemaName.LIVE_SERVER_MESSAGE, text) as? SchemaResult.Invalid
    if (invalid != null) {
      JsonSchemas.log("Gemini Live message", invalid)
      return emptyList()
    }
    val message = JsonParser.parseString(text).asJsonObject
    return try {
      events(message)
    } catch (error: IllegalArgumentException) {
      JsonSchemas.log("Gemini Live message", "unreadable value: ${error.message}")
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
      val data = inline.get("data").asString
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
        name = call.get("name").asString,
        args = call.optObject("args") ?: JsonObject()
      )
    }
}

/** A field that is absent or JSON null; the schema has already checked that any other value has the expected type. */
private fun JsonObject.field(name: String): JsonElement? = get(name)?.takeUnless { it.isJsonNull }

private fun JsonObject.optObject(name: String): JsonObject? = field(name)?.asJsonObject

private fun JsonObject.optList(name: String): List<JsonElement> = field(name)?.asJsonArray?.toList().orEmpty()

private fun JsonObject.optString(name: String): String? = field(name)?.asString

private fun JsonObject.optBoolean(name: String): Boolean? = field(name)?.asBoolean

private fun objectOf(element: JsonElement) = element.asJsonObject

private fun string(element: JsonElement) = element.asString
