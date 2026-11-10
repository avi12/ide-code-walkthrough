package dev.avi.walkthrough.agent.api

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult

/** What a parse of a server's reply came to. */
internal sealed interface WireResult<out T> {
  data class Parsed<T>(
    val value: T
  ) : WireResult<T>

  data class Malformed(
    val reason: String
  ) : WireResult<Nothing>
}

/** The OpenAI-style request and response shapes. Pure: no platform and no network. */
@Suppress("TooManyFunctions")
internal object OpenAiWire {
  /** The `reasoning_effort` values OpenAI accepts. */
  private val REASONING_EFFORTS = setOf(Effort.LOW, Effort.MEDIUM, Effort.HIGH)

  fun chatBody(
    model: ModelId,
    prompt: String,
    provider: ApiProvider,
    effort: Effort?
  ): String {
    val body = JsonObject()
    body.addProperty("model", model.value)
    val message = JsonObject()
    message.addProperty("role", "user")
    message.addProperty("content", prompt)
    body.add("messages", JsonArray().apply { add(message) })
    val isReasoning = provider == ApiProvider.OPENAI && effort in REASONING_EFFORTS
    if (isReasoning) {
      body.addProperty("reasoning_effort", checkNotNull(effort).id)
    }
    return body.toString()
  }

  /** Why a built request body breaks its schema, or null when it fits. A violation is a bug in the builder. */
  fun chatBodyViolation(body: String): String? =
    (JsonSchemas.validate(SchemaName.OPENAI_CHAT_REQUEST, body) as? SchemaResult.Invalid)?.summary()

  fun parseChat(json: String): WireResult<String> =
    parse(SchemaName.OPENAI_CHAT_RESPONSE, json) { root ->
      root
        .getAsJsonArray("choices")[0]
        .asJsonObject
        .getAsJsonObject("message")
        .get("content")
        .asString
    }

  fun parseModels(json: String): WireResult<List<ModelId>> =
    parse(SchemaName.OPENAI_MODELS_RESPONSE, json) { root ->
      ids(
        root.getAsJsonArray("data").map {
          it.asJsonObject
        },
        "id"
      )
    }

  fun parseOllamaTags(json: String): WireResult<List<ModelId>> =
    parse(SchemaName.OLLAMA_TAGS_RESPONSE, json) { root ->
      ids(root.getAsJsonArray("models").map { it.asJsonObject }, "name")
    }

  /** The `error.message` of an error body, or null when the body has none. */
  fun errorMessage(json: String): String? {
    val root = parseObject(json) ?: return null
    val error = root.get("error") ?: return null
    val text =
      when {
        error.isJsonObject -> error.asJsonObject.get("message")
        else -> error
      }
    return text
      ?.takeIf { it.isJsonPrimitive }
      ?.asString
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
  }

  /** The words for a failed call. Never includes [key]: servers sometimes echo it. */
  fun failure(
    provider: ApiProvider,
    status: Int,
    body: String,
    model: ModelId,
    key: ApiKey?
  ): String {
    val name = provider.displayName
    val serverText = errorMessage(body)?.let { redact(it, key) }
    return when (status) {
      HttpStatus.UNAUTHORIZED -> {
        "$name rejected the API key (401). Check the key in Settings."
      }

      HttpStatus.NOT_FOUND -> {
        "$name has no model \"${model.value}\" (404). Pick another model in the model picker."
      }

      HttpStatus.TOO_MANY_REQUESTS -> {
        "$name is rate limiting or out of quota (429). Wait a moment and try again."
      }

      else -> {
        "$name failed with HTTP $status" + serverText?.let { ": $it" }.orEmpty()
      }
    }
  }

  private fun redact(
    text: String,
    key: ApiKey?
  ) = key?.let { text.replace(it.value, "***") } ?: text

  private fun ids(
    items: List<JsonObject>,
    field: String
  ) = items.map { ModelId(it.get(field).asString) }.distinct()

  private fun <T> parse(
    schema: SchemaName,
    json: String,
    read: (JsonObject) -> T
  ): WireResult<T> {
    val root = parseObject(json) ?: return WireResult.Malformed("not a JSON object")
    return when (val result = JsonSchemas.validate(schema, root)) {
      SchemaResult.Valid -> WireResult.Parsed(read(root))
      is SchemaResult.Invalid -> WireResult.Malformed(result.summary())
    }
  }

  private fun parseObject(json: String): JsonObject? =
    try {
      JsonParser.parseString(json).takeIf { it.isJsonObject }?.asJsonObject
    } catch (ignored: JsonParseException) {
      null
    }
}
