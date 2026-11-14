package dev.avi.walkthrough.agent.api

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.schema.JsonSchemas
import dev.avi.walkthrough.schema.SchemaName
import dev.avi.walkthrough.schema.SchemaResult

/** The Anthropic Messages wire format as pure functions: build the request body, read the reply. */
internal object AnthropicWire {
  const val VERSION = "2023-06-01"
  const val MESSAGES_PATH = "v1/messages"

  private const val ANSWER_TOKENS = 8192
  private const val LOW_THINKING_TOKENS = 2048
  private const val MEDIUM_THINKING_TOKENS = 8192
  private const val HIGH_THINKING_TOKENS = 16384
  private const val XHIGH_THINKING_TOKENS = 24000
  private const val MAX_THINKING_TOKENS = 32000
  private const val TEXT_BLOCK = "text"

  /** Extended thinking budget for [effort]; null means no thinking. */
  fun thinkingBudget(effort: Effort?): Int? =
    when (effort) {
      null -> null
      Effort.LOW -> LOW_THINKING_TOKENS
      Effort.MEDIUM -> MEDIUM_THINKING_TOKENS
      Effort.HIGH -> HIGH_THINKING_TOKENS
      Effort.XHIGH -> XHIGH_THINKING_TOKENS
      Effort.MAX -> MAX_THINKING_TOKENS
    }

  fun requestBody(
    model: ModelId?,
    effort: Effort?,
    prompt: String
  ): String {
    val budget = thinkingBudget(effort)
    val body = JsonObject()
    body.addProperty("model", (model ?: checkNotNull(ApiProvider.ANTHROPIC.defaultModel)).value)
    body.addProperty("max_tokens", ANSWER_TOKENS + (budget ?: 0))
    if (budget != null) {
      val thinking = JsonObject()
      thinking.addProperty("type", "enabled")
      thinking.addProperty("budget_tokens", budget)
      body.add("thinking", thinking)
    }
    val message = JsonObject()
    message.addProperty("role", "user")
    message.addProperty("content", prompt)
    val messages = JsonArray()
    messages.add(message)
    body.add("messages", messages)
    return body.toString()
  }

  /** Null when [body] is a valid request; otherwise why not. Covers the budget-below-max_tokens rule too. */
  fun requestProblem(body: String): String? {
    val invalid = JsonSchemas.validate(SchemaName.ANTHROPIC_MESSAGE_REQUEST, body) as? SchemaResult.Invalid
    if (invalid != null) {
      return invalid.summary()
    }
    val json = JsonParser.parseString(body).asJsonObject
    val budget = json.getAsJsonObject("thinking")?.get("budget_tokens")?.asInt ?: return null
    val isBelowMaxTokens = budget < json.get("max_tokens").asInt
    return "thinking budget must be below max_tokens".takeUnless { isBelowMaxTokens }
  }

  /** Turns a finished HTTP exchange into a reply; [key] is scrubbed from any message that quotes the server. */
  fun reply(
    status: Int,
    body: String,
    key: ApiKey?
  ): ChatReply =
    if (status == HttpStatus.OK) {
      success(body)
    } else {
      ChatReply.Failed(failureMessage(status, body).scrub(key))
    }

  fun String.scrub(key: ApiKey?): String = key?.let { replace(it.value, "***") } ?: this

  private fun success(body: String): ChatReply {
    val invalid = JsonSchemas.validate(SchemaName.ANTHROPIC_MESSAGE_RESPONSE, body) as? SchemaResult.Invalid
    if (invalid != null) {
      return ChatReply.Failed("The Anthropic API sent an unexpected reply: ${invalid.summary()}")
    }
    val blocks = JsonParser.parseString(body).asJsonObject.getAsJsonArray("content")
    val text =
      blocks
        .map { it.asJsonObject }
        .filter { it.get("type").asString == TEXT_BLOCK }
        .mapNotNull { it.get("text")?.asString }
        .joinToString("")
    return if (text.isBlank()) {
      ChatReply.Failed("The Anthropic API replied with no text")
    } else {
      ChatReply.Answered(text = text, conversation = null)
    }
  }

  private fun failureMessage(
    status: Int,
    body: String
  ): String {
    val suffix = errorMessage(body)?.let { ": $it" }.orEmpty()
    return when (status) {
      HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN -> "The Anthropic API rejected the API key (HTTP $status)"
      HttpStatus.TOO_MANY_REQUESTS -> "The Anthropic API rate limit was reached, try again shortly$suffix"
      HttpStatus.OVERLOADED -> "The Anthropic API is overloaded, try again shortly$suffix"
      else -> "The Anthropic API failed (HTTP $status)$suffix"
    }
  }

  private fun errorMessage(body: String): String? =
    try {
      JsonParser
        .parseString(body)
        .asJsonObject
        .getAsJsonObject("error")
        ?.get("message")
        ?.asString
    } catch (_: JsonParseException) {
      null
    } catch (_: IllegalStateException) {
      null
    }
}
