package dev.avi.walkthrough.agent.api

import com.google.gson.JsonParser
import dev.avi.walkthrough.agent.ChatReply
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.model.ModelId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class OpenAiCompatibleTransportTest {
  private val ok = Canned(200, """{"choices":[{"message":{"role":"assistant","content":"hello"}}]}""")
  private val chat = "/v1/chat/completions"

  private fun transport(
    server: FakeServer,
    provider: ApiProvider = ApiProvider.OPENAI_COMPATIBLE,
    key: ApiKey? = null,
    model: ModelId? = ModelId("m1"),
    effort: Effort? = null
  ) = OpenAiCompatibleTransport(
    ApiConfig(provider = provider, baseUrl = server.baseUrl, key = key, model = model, effort = effort),
    ModelDiscovery()
  )

  private fun failure(reply: ChatReply) = (reply as ChatReply.Failed).message

  @Test
  fun `a reply is the first choice's text and the body carries model and message`() {
    FakeServer(mapOf(chat to ok)).use { server ->
      val reply = transport(server).ask("hi")
      assertEquals(ChatReply.Answered("hello", null), reply)
      val body = JsonParser.parseString(server.seen.single().body).asJsonObject
      assertEquals("m1", body.get("model").asString)
      val message = body.getAsJsonArray("messages")[0].asJsonObject
      assertEquals("user", message.get("role").asString)
      assertEquals("hi", message.get("content").asString)
    }
  }

  @Test
  fun `a key is sent as a bearer token and no key sends no header`() {
    FakeServer(mapOf(chat to ok)).use { server ->
      transport(server).ask("a")
      transport(server, key = ApiKey("sk-secret")).ask("b")
      assertNull(server.seen[0].authorization)
      assertEquals("Bearer sk-secret", server.seen[1].authorization)
    }
  }

  @Test
  fun `reasoning effort goes only to OpenAI`() {
    FakeServer(mapOf(chat to ok)).use { server ->
      transport(server, provider = ApiProvider.OPENAI, key = ApiKey("k"), effort = Effort.HIGH).ask("a")
      transport(server, provider = ApiProvider.OLLAMA, effort = Effort.HIGH).ask("b")
      transport(server, provider = ApiProvider.OPENAI, key = ApiKey("k"), effort = null).ask("c")
      assertTrue(server.seen[0].body.contains(""""reasoning_effort":"high""""))
      assertFalse(server.seen[1].body.contains("reasoning_effort"))
      assertFalse(server.seen[2].body.contains("reasoning_effort"))
    }
  }

  @Test
  fun `error statuses become human messages that never include the key`() {
    val echoing = """{"error":{"message":"Incorrect API key provided: sk-secret"}}"""
    val replies =
      mapOf(
        "/v1/chat/completions" to Canned(401, echoing)
      )
    FakeServer(replies).use { server ->
      val message = failure(transport(server, key = ApiKey("sk-secret")).ask("x"))
      assertTrue(message.contains("401"))
      assertFalse(message.contains("sk-secret"))
    }
    FakeServer(mapOf(chat to Canned(404, "{}"))).use { server ->
      val message = failure(transport(server).ask("x"))
      assertTrue(message.contains("no model \"m1\""))
    }
    FakeServer(mapOf(chat to Canned(429, "{}"))).use { server ->
      assertTrue(failure(transport(server).ask("x")).contains("429"))
    }
    val detail = Canned(500, """{"error":{"message":"boom with sk-secret"}}""")
    FakeServer(mapOf(chat to detail)).use { server ->
      val message = failure(transport(server, key = ApiKey("sk-secret")).ask("x"))
      assertTrue(message.contains("boom"))
      assertFalse(message.contains("sk-secret"))
    }
  }

  @Test
  fun `a request body that breaks its schema fails fast and is never sent`() {
    FakeServer(mapOf(chat to ok)).use { server ->
      val config = ApiConfig(ApiProvider.OLLAMA, server.baseUrl, key = null, model = ModelId("m"), effort = null)
      val bad = OpenAiCompatibleTransport(config, ModelDiscovery()) { _, _, _, _ -> """{"model":"m","extra":1}""" }
      assertTrue(failure(bad.ask("x")).contains("bad request body"))
      assertTrue(server.seen.isEmpty())
    }
  }

  @Test
  fun `built bodies satisfy the request schema`() {
    val body = OpenAiWire.chatBody(ModelId("m"), "hi", ApiProvider.OPENAI, Effort.HIGH)
    assertNull(OpenAiWire.chatBodyViolation(body))
    assertTrue(OpenAiWire.chatBodyViolation("""{"model":"","messages":[]}""") != null)
  }

  @Test
  fun `a malformed success body fails`() {
    FakeServer(mapOf(chat to Canned(200, """{"choices":[]}"""))).use { server ->
      assertTrue(failure(transport(server).ask("x")).contains("unexpected reply"))
    }
  }

  @Test
  fun `a closed local port says to start the server`() {
    val closed = FakeServer(emptyMap()).use { it.baseUrl }
    val config = ApiConfig(ApiProvider.OLLAMA, closed, key = null, model = ModelId("m"), effort = null)
    val message = failure(OpenAiCompatibleTransport(config, ModelDiscovery()).ask("x"))
    assertTrue(message.contains("Start Ollama"), message)
  }

  @Test
  fun `no model uses the first one the server lists, or asks to pick one`() {
    val models = Canned(200, """{"data":[{"id":"first"},{"id":"second"}]}""")
    FakeServer(mapOf(chat to ok, "/v1/models" to models)).use { server ->
      transport(server, model = null).ask("x")
      assertTrue(
        server.seen
          .last()
          .body
          .contains(""""model":"first"""")
      )
    }
    FakeServer(mapOf(chat to ok)).use { server ->
      assertTrue(failure(transport(server, model = null).ask("x")).contains("Pick a model"))
    }
  }

  @Test
  fun `OpenAI with no model uses the default`() {
    FakeServer(mapOf(chat to ok)).use { server ->
      transport(server, provider = ApiProvider.OPENAI, key = ApiKey("k"), model = null).ask("x")
      val expected = """"model":"${OpenAiCompatibleTransport.DEFAULT_OPENAI_MODEL.value}""""
      assertTrue(
        server.seen
          .single()
          .body
          .contains(expected)
      )
    }
  }
}
