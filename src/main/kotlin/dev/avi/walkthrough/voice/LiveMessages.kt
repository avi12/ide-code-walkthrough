package dev.avi.walkthrough.voice

import com.google.gson.Gson
import com.google.gson.JsonArray
import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonPrimitive
import java.util.Base64

/** The Live API's schema types a function parameter can have. */
internal enum class ParameterType { STRING, INTEGER, BOOLEAN }

internal data class FunctionParameter(
  val name: String,
  val type: ParameterType,
  val description: String,
  val isRequired: Boolean
)

/** A function Gemini may call, declared in the setup message. */
internal data class FunctionDeclaration(
  val name: String,
  val description: String,
  val parameters: List<FunctionParameter>
)

internal data class SetupOptions(
  val model: LiveModel,
  val voice: LiveVoice,
  val systemInstruction: String,
  val tools: List<FunctionDeclaration>,
  val resumeHandle: ResumeHandle?
)

/** One JSON message for the Live API socket, built only by [LiveMessages]. */
@JvmInline
internal value class ClientMessage(
  val json: String
)

/** The answer to one [FunctionCall]: the same id and name, and what came of it in a sentence or two. */
internal data class FunctionResponse(
  val id: ToolCallId,
  val name: String,
  val result: String
)

/** Builds the client messages as the reference client's `messages.ts` does (see [ServerMessages] for the replies). Pure. */
internal object LiveMessages {
  private const val MODEL_PREFIX = "models/"
  private const val RESPONSE_MODALITY_AUDIO = "AUDIO"
  private const val USER_ROLE = "user"
  private val gson = Gson()

  fun setup(options: SetupOptions): ClientMessage {
    val generationConfig =
      json(
        "responseModalities" to array(JsonPrimitive(RESPONSE_MODALITY_AUDIO)),
        "speechConfig" to
          json("voiceConfig" to json("prebuiltVoiceConfig" to json("voiceName" to JsonPrimitive(options.voice.value))))
      )
    val resumption = options.resumeHandle?.let { json("handle" to JsonPrimitive(it.value)) } ?: JsonObject()
    val declarations = JsonArray().apply { options.tools.forEach { add(declaration(it)) } }
    val setup =
      json(
        "model" to JsonPrimitive("$MODEL_PREFIX${options.model.value}"),
        "generationConfig" to generationConfig,
        "systemInstruction" to json("parts" to array(textPart(options.systemInstruction))),
        "tools" to array(json("functionDeclarations" to declarations)),
        "inputAudioTranscription" to JsonObject(),
        "outputAudioTranscription" to JsonObject(),
        "contextWindowCompression" to json("slidingWindow" to JsonObject()),
        "sessionResumption" to resumption
      )
    return ClientMessage(gson.toJson(json("setup" to setup)))
  }

  /** Mic audio: 16-bit little-endian PCM at [LiveDefaults.MIC_SAMPLE_RATE]. */
  fun audio(pcm: ByteArray): ClientMessage {
    val blob =
      json(
        "mimeType" to JsonPrimitive(LiveDefaults.MIC_MIME_TYPE),
        "data" to JsonPrimitive(Base64.getEncoder().encodeToString(pcm))
      )
    return ClientMessage(gson.toJson(json("realtimeInput" to json("audio" to blob))))
  }

  fun audioEnd() = ClientMessage(gson.toJson(json("realtimeInput" to json("audioStreamEnd" to JsonPrimitive(true)))))

  /**
   * A text turn from the IDE. Without [isTurnComplete] it is context Gemini keeps without answering (the reference's
   * page content); with it, Gemini answers it out loud.
   */
  fun text(
    text: String,
    isTurnComplete: Boolean
  ): ClientMessage {
    val turn = json("role" to JsonPrimitive(USER_ROLE), "parts" to array(textPart(text)))
    val content = json("turns" to array(turn), "turnComplete" to JsonPrimitive(isTurnComplete))
    return ClientMessage(gson.toJson(json("clientContent" to content)))
  }

  fun toolResponse(responses: List<FunctionResponse>): ClientMessage {
    val items = JsonArray()
    responses.forEach { response ->
      items.add(
        json(
          "id" to JsonPrimitive(response.id.value),
          "name" to JsonPrimitive(response.name),
          "response" to json("result" to JsonPrimitive(response.result))
        )
      )
    }
    return ClientMessage(gson.toJson(json("toolResponse" to json("functionResponses" to items))))
  }

  private fun declaration(function: FunctionDeclaration): JsonObject {
    val declaration =
      json("name" to JsonPrimitive(function.name), "description" to JsonPrimitive(function.description))
    if (function.parameters.isEmpty()) {
      return declaration
    }
    val properties = JsonObject()
    function.parameters.forEach { parameter ->
      properties.add(
        parameter.name,
        json("type" to JsonPrimitive(parameter.type.name), "description" to JsonPrimitive(parameter.description))
      )
    }
    val required = JsonArray().apply { function.parameters.filter { it.isRequired }.forEach { add(it.name) } }
    declaration.add(
      "parameters",
      json("type" to JsonPrimitive("OBJECT"), "properties" to properties, "required" to required)
    )
    return declaration
  }

  private fun textPart(text: String) = json("text" to JsonPrimitive(text))

  private fun json(vararg fields: Pair<String, JsonElement>) =
    JsonObject().apply {
      fields.forEach { (name, value) -> add(name, value) }
    }

  private fun array(vararg items: JsonElement) = JsonArray().apply { items.forEach(::add) }
}
