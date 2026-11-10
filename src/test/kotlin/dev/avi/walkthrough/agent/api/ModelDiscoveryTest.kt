package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.model.ModelId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.util.concurrent.TimeUnit

internal class ModelDiscoveryTest {
  private val openAiList = Canned(200, """{"data":[{"id":"a"},{"id":"b"}]}""")
  private val tags = Canned(200, """{"models":[{"name":"llama3:8b"}]}""")

  @Test
  fun `OpenAI style listing finds the ids and sends the key when there is one`() {
    FakeServer(mapOf("/v1/models" to openAiList)).use { server ->
      val found = ModelDiscovery().discover(ApiProvider.LM_STUDIO, server.baseUrl, ApiKey("k"))
      assertEquals(DiscoveryResult.Found(listOf(ModelId("a"), ModelId("b"))), found)
      assertEquals("Bearer k", server.seen.single().authorization)
    }
    FakeServer(mapOf("/v1/models" to openAiList)).use { server ->
      ModelDiscovery().discover(ApiProvider.LM_STUDIO, server.baseUrl, null)
      assertNull(server.seen.single().authorization)
    }
  }

  @Test
  fun `Ollama falls back to its tags`() {
    FakeServer(mapOf("/api/tags" to tags)).use { server ->
      val found = ModelDiscovery().discover(ApiProvider.OLLAMA, server.baseUrl, null)
      assertEquals(DiscoveryResult.Found(listOf(ModelId("llama3:8b"))), found)
    }
  }

  @Test
  fun `other providers do not try the tags`() {
    FakeServer(mapOf("/api/tags" to tags)).use { server ->
      val result = ModelDiscovery().discover(ApiProvider.LM_STUDIO, server.baseUrl, null)
      assertTrue(result is DiscoveryResult.Unreachable)
    }
  }

  @Test
  fun `a closed port is unreachable`() {
    val closed = FakeServer(emptyMap()).use { it.baseUrl }
    assertTrue(ModelDiscovery().discover(ApiProvider.OLLAMA, closed, null) is DiscoveryResult.Unreachable)
  }

  @Test
  fun `a result is cached for 30 seconds then looked up again`() {
    var clock = 0L
    FakeServer(mapOf("/v1/models" to openAiList)).use { server ->
      val discovery = ModelDiscovery { clock }
      assertNull(discovery.cached(ApiProvider.OLLAMA, server.baseUrl))
      discovery.models(ApiProvider.OLLAMA, server.baseUrl, null)
      discovery.models(ApiProvider.OLLAMA, server.baseUrl, null)
      assertEquals(1, server.seen.size)
      assertFalse(discovery.beginRefreshIfStale(ApiProvider.OLLAMA, server.baseUrl))
      clock += TimeUnit.SECONDS.toNanos(31)
      assertTrue(discovery.beginRefreshIfStale(ApiProvider.OLLAMA, server.baseUrl))
      assertFalse(discovery.beginRefreshIfStale(ApiProvider.OLLAMA, server.baseUrl))
      discovery.finishRefresh(ApiProvider.OLLAMA, server.baseUrl)
      discovery.models(ApiProvider.OLLAMA, server.baseUrl, null)
      assertEquals(2, server.seen.size)
    }
  }
}
