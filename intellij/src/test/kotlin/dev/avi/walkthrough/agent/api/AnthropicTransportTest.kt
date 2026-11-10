package dev.avi.walkthrough.agent.api

import com.google.gson.JsonParser
import com.sun.net.httpserver.HttpServer
import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.net.HttpHeader
import dev.avi.walkthrough.net.HttpStatus
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.net.InetAddress
import java.net.InetSocketAddress

class AnthropicTransportTest {
  private var status = HttpStatus.OK
  private var responseBody = ""
  private var seenBody = ""
  private var seenKey: String? = null
  private var seenVersion: String? = null
  private var seenPath = ""

  private val server: HttpServer =
    HttpServer.create(InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0).apply {
      createContext("/") { exchange ->
        seenBody = exchange.requestBody.readAllBytes().decodeToString()
        seenKey = exchange.requestHeaders.getFirst(HttpHeader.X_API_KEY)
        seenVersion = exchange.requestHeaders.getFirst(HttpHeader.ANTHROPIC_VERSION)
        seenPath = exchange.requestURI.path
        val bytes = responseBody.toByteArray()
        exchange.sendResponseHeaders(status, bytes.size.toLong())
        exchange.responseBody.use { it.write(bytes) }
      }
      start()
    }

  @AfterEach
  fun stop() = server.stop(0)

  private fun transport(
    effort: Effort? = null,
    model: ModelId? = null
  ) = AnthropicTransport(
    ApiConfig(
      provider = ApiProvider.ANTHROPIC,
      baseUrl = BaseUrl.of("http://127.0.0.1:${server.address.port}"),
      key = ApiKey(KEY),
      model = model,
      effort = effort
    )
  )

  private fun failure(
    code: Int,
    body: String
  ): String {
    status = code
    responseBody = body
    return (transport().ask("hi") as ChatReply.Failed).message
  }

  @Test
  fun `joins only the text blocks and sends key, version and path`() {
    responseBody =
      """{"content":[{"type":"thinking","thinking":"hmm"},{"type":"text","text":"Hello "},{"type":"text","text":"world"}]}"""
    val reply = transport().ask("question") as ChatReply.Answered
    assertEquals("Hello world", reply.text)
    assertEquals(KEY, seenKey)
    assertEquals("2023-06-01", seenVersion)
    assertEquals("/v1/messages", seenPath)
    val body = JsonParser.parseString(seenBody).asJsonObject
    assertEquals("claude-sonnet-5-5", body.get("model").asString)
    assertFalse(body.has("thinking"))
    assertEquals(
      "question",
      body
        .getAsJsonArray("messages")[0]
        .asJsonObject
        .get("content")
        .asString
    )
  }

  @Test
  fun `effort becomes a thinking budget below max tokens`() {
    responseBody = """{"content":[{"type":"text","text":"ok"}]}"""
    val expected = mapOf(Effort.LOW to 2048, Effort.MEDIUM to 8192, Effort.HIGH to 16384, Effort.MAX to 32000)
    expected.forEach { (effort, budget) ->
      transport(effort, ModelId("claude-opus")).ask("q")
      val body = JsonParser.parseString(seenBody).asJsonObject
      assertEquals(budget, body.getAsJsonObject("thinking").get("budget_tokens").asInt)
      assertTrue(body.get("max_tokens").asInt > budget)
      assertEquals("claude-opus", body.get("model").asString)
    }
    assertNull(AnthropicWire.thinkingBudget(null))
  }

  @Test
  fun `bad key statuses never echo the key`() {
    listOf(HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN).forEach { code ->
      val message = failure(code, """{"error":{"message":"invalid key $KEY"}}""")
      assertTrue(message.contains("API key"))
      assertFalse(message.contains(KEY))
    }
  }

  @Test
  fun `rate limit and overload are named`() {
    assertTrue(failure(HttpStatus.TOO_MANY_REQUESTS, "{}").contains("rate limit"))
    assertTrue(failure(HttpStatus.OVERLOADED, "{}").contains("overloaded"))
  }

  @Test
  fun `other errors carry the error message with the key scrubbed`() {
    val message = failure(HttpStatus.BAD_REQUEST, """{"error":{"message":"bad model, key $KEY"}}""")
    assertTrue(message.contains("bad model"))
    assertFalse(message.contains(KEY))
    assertTrue(failure(HttpStatus.UNAVAILABLE, "not json").contains("503"))
  }

  @Test
  fun `an invalid request fails fast without being sent`() {
    seenPath = "untouched"
    val message = (transport().ask("") as ChatReply.Failed).message
    assertTrue(message.contains("invalid"))
    assertEquals("untouched", seenPath)
  }

  @Test
  fun `built bodies satisfy the request schema and bad ones are named`() {
    Effort.entries.forEach { assertNull(AnthropicWire.requestProblem(AnthropicWire.requestBody(null, it, "q"))) }
    assertNull(AnthropicWire.requestProblem(AnthropicWire.requestBody(null, null, "q")))
    val small =
      """{"model":"m","max_tokens":1024,"thinking":{"type":"enabled","budget_tokens":1024},""" +
        """"messages":[{"role":"user","content":"q"}]}"""
    assertTrue(AnthropicWire.requestProblem(small).orEmpty().contains("below"))
    val tiny = small.replace("\"budget_tokens\":1024", "\"budget_tokens\":10")
    assertTrue(AnthropicWire.requestProblem(tiny).orEmpty().contains("budget_tokens"))
  }

  @Test
  fun `a reply of the wrong shape fails`() {
    assertTrue(failure(HttpStatus.OK, """{"nope":1}""").contains("unexpected"))
  }

  @Test
  fun `an unreachable server fails without the key`() {
    val config =
      ApiConfig(
        provider = ApiProvider.ANTHROPIC,
        baseUrl = BaseUrl.of("http://127.0.0.1:1"),
        key = ApiKey(KEY),
        model = null,
        effort = null
      )
    val message = (AnthropicTransport(config).ask("q") as ChatReply.Failed).message
    assertTrue(message.contains("Could not reach"))
    assertFalse(message.contains(KEY))
  }

  private companion object {
    const val KEY = "sk-ant-secret-123"
  }
}
