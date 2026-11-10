package dev.avi.walkthrough.agent.api

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class LocalServersTest {
  @Test
  fun `it probes the address's host and port within the short timeout`() {
    val probes = mutableListOf<Triple<String, Int, Int>>()
    val connect =
      LocalServers.Connect { host, port, timeout ->
        probes += Triple(host, port, timeout)
        true
      }
    assertTrue(LocalServers.isReachable(BaseUrl.of("http://localhost:11434/v1"), connect))
    LocalServers.isReachable(BaseUrl.of("https://example.test/v1"), connect)
    assertEquals(Triple("localhost", 11434, 300), probes[0])
    assertEquals(Triple("example.test", 443, 300), probes[1])
  }

  @Test
  fun `no answer means not reachable`() {
    assertFalse(LocalServers.isReachable(BaseUrl.of("http://localhost:1234/v1")) { _, _, _ -> false })
  }

  @Test
  fun `the real connect finds a listening port and not a closed one`() {
    val server = FakeServer(emptyMap())
    val url = server.baseUrl
    assertTrue(LocalServers.isReachable(url))
    server.close()
    assertFalse(LocalServers.isReachable(url))
  }
}
