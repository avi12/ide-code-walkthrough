package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.AgentLaunch
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Test

class ApiProviderTest {
  @Test
  fun `every provider has exactly one agent kind`() {
    ApiProvider.entries.forEach { provider ->
      val kinds = AgentKind.entries.filter { (it.launch as? AgentLaunch.Api)?.provider == provider }
      assertEquals(1, kinds.size, provider.id)
    }
  }

  @Test
  fun `provider ids are unique and do not clash with agent ids`() {
    val ids = ApiProvider.entries.map { it.id }
    assertEquals(ids.size, ids.toSet().size)
    assertEquals(
      AgentKind.entries.size,
      AgentKind.entries
        .map { it.id }
        .toSet()
        .size
    )
  }

  @Test
  fun `a hosted provider that needs a key names its variable, address and default model`() {
    ApiProvider.entries.filter { it.access == ApiAccess.KEY_REQUIRED }.forEach {
      assertNotNull(it.keyVariable, it.id)
      assertNotNull(it.defaultBaseUrl, it.id)
      assertNotNull(it.defaultModel, it.id)
    }
  }
}
