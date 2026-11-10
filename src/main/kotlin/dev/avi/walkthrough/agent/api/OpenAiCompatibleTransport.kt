package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.ChatTransport
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.HttpStatus
import dev.avi.walkthrough.net.HttpTimeouts
import dev.avi.walkthrough.net.MediaType
import java.io.IOException
import java.net.ConnectException
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.net.http.HttpTimeoutException

/** Chats through `POST {baseUrl}/chat/completions`: OpenAI, Ollama, LM Studio and other compatible servers. */
internal class OpenAiCompatibleTransport(
  private val config: ApiConfig,
  private val discovery: ModelDiscovery = ModelDiscovery.shared,
  private val buildBody: (ModelId, String, ApiProvider, Effort?) -> String = { model, prompt, provider, effort ->
    OpenAiWire.chatBody(model = model, prompt = prompt, provider = provider, effort = effort)
  }
) : ChatTransport {
  private val client by lazy { HttpClient.newBuilder().connectTimeout(HttpTimeouts.CHAT_CONNECT).build() }

  override fun ask(prompt: String): ChatReply {
    val model =
      when (val chosen = chooseModel()) {
        is ModelChoice.Chosen -> chosen.model
        is ModelChoice.None -> return ChatReply.Failed(chosen.reason)
      }
    val body = buildBody(model, prompt, config.provider, config.effort)
    OpenAiWire.chatBodyViolation(body)?.let { return ChatReply.Failed("Internal error, bad request body: $it") }
    val builder =
      HttpRequest
        .newBuilder(config.baseUrl.resolve("chat/completions"))
        .timeout(HttpTimeouts.CHAT_REPLY)
        .header(HttpHeader.CONTENT_TYPE, MediaType.JSON)
        .header(HttpHeader.ACCEPT, MediaType.JSON)
        .POST(HttpRequest.BodyPublishers.ofString(body))
    config.key?.let { builder.header(HttpHeader.AUTHORIZATION, "Bearer ${it.value}") }
    val response =
      try {
        client.send(builder.build(), HttpResponse.BodyHandlers.ofString())
      } catch (error: ConnectException) {
        return ChatReply.Failed(unreachable(error))
      } catch (ignored: HttpTimeoutException) {
        return ChatReply.Failed("${config.provider.displayName} did not answer in time")
      } catch (error: IOException) {
        return ChatReply.Failed("${config.provider.displayName} could not be reached: ${error.javaClass.simpleName}")
      } catch (error: InterruptedException) {
        Thread.currentThread().interrupt()
        return ChatReply.Failed("The request was cancelled")
      }
    return reply(response.statusCode(), response.body(), model)
  }

  private fun reply(
    status: Int,
    body: String,
    model: ModelId
  ): ChatReply {
    if (status != HttpStatus.OK) {
      return ChatReply.Failed(OpenAiWire.failure(config.provider, status, body, model, config.key))
    }
    return when (val parsed = OpenAiWire.parseChat(body)) {
      is WireResult.Parsed -> ChatReply.Answered(text = parsed.value, conversation = null)
      is WireResult.Malformed -> ChatReply.Failed("${config.provider.displayName} sent an unexpected reply")
    }
  }

  private fun unreachable(error: ConnectException): String {
    val provider = config.provider
    if (!provider.isLocal) {
      return "Could not connect to ${config.baseUrl.value}: ${error.message.orEmpty()}"
    }
    val product = provider.displayName.substringBefore(" (")
    return "Could not connect to ${provider.displayName} at ${config.baseUrl.value}. Start $product and try again."
  }

  private sealed interface ModelChoice {
    data class Chosen(
      val model: ModelId
    ) : ModelChoice

    data class None(
      val reason: String
    ) : ModelChoice
  }

  private fun chooseModel(): ModelChoice {
    config.model?.let { return ModelChoice.Chosen(it) }
    if (config.provider == ApiProvider.OPENAI) {
      return ModelChoice.Chosen(DEFAULT_OPENAI_MODEL)
    }
    val found = discovery.models(config.provider, config.baseUrl, config.key)
    val first = (found as? DiscoveryResult.Found)?.models?.firstOrNull()
    return if (first != null) {
      ModelChoice.Chosen(first)
    } else {
      ModelChoice.None("Pick a model for ${config.provider.displayName} in the model picker: it listed none to use.")
    }
  }

  companion object {
    val DEFAULT_OPENAI_MODEL = ModelId("gpt-5-mini")
  }
}
