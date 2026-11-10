package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.ChatTransport
import dev.avi.walkthrough.agent.api.AnthropicWire.scrub
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.MediaType
import java.io.IOException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Duration

/** Plain chat over the Anthropic Messages API; the key goes only in the request header. */
internal class AnthropicTransport(
  private val config: ApiConfig
) : ChatTransport {
  private val client: HttpClient by lazy { HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build() }

  override fun ask(prompt: String): ChatReply {
    val key = config.key ?: return ChatReply.Failed("The Anthropic API needs an API key")
    val body = AnthropicWire.requestBody(model = config.model, effort = config.effort, prompt = prompt)
    val problem = AnthropicWire.requestProblem(body)
    if (problem != null) {
      return ChatReply.Failed("The request to the Anthropic API is invalid: $problem")
    }
    val request =
      HttpRequest
        .newBuilder(config.baseUrl.resolve(AnthropicWire.MESSAGES_PATH))
        .timeout(REQUEST_TIMEOUT)
        .header(HttpHeader.X_API_KEY, key.value)
        .header(HttpHeader.ANTHROPIC_VERSION, AnthropicWire.VERSION)
        .header(HttpHeader.CONTENT_TYPE, MediaType.JSON)
        .POST(HttpRequest.BodyPublishers.ofString(body))
        .build()
    return try {
      val response = client.send(request, HttpResponse.BodyHandlers.ofString())
      AnthropicWire.reply(status = response.statusCode(), body = response.body(), key = key)
    } catch (error: IOException) {
      ChatReply.Failed("Could not reach the Anthropic API: ${error.javaClass.simpleName}".scrub(key))
    } catch (_: InterruptedException) {
      Thread.currentThread().interrupt()
      ChatReply.Failed("The request to the Anthropic API was cancelled")
    }
  }

  private companion object {
    val CONNECT_TIMEOUT: Duration = Duration.ofSeconds(15)
    val REQUEST_TIMEOUT: Duration = Duration.ofMinutes(5)
  }
}
