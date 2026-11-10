package dev.avi.walkthrough.agent

import dev.avi.walkthrough.AgentChoice
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

internal class AgentRegistryTest {
  private val copilot = AgentKind.MICROSOFT_COPILOT

  @Test
  fun `auto never picks microsoft copilot`() {
    assertNull(AgentRegistry.choose(AgentChoice.Auto, preferred = null, installed = emptyList()))
    assertNull(AgentRegistry.choose(AgentChoice.Auto, preferred = copilot, installed = emptyList()))
    val installed = listOf(AgentKind.CODEX)
    assertEquals(AgentKind.CODEX, AgentRegistry.choose(AgentChoice.Auto, preferred = copilot, installed = installed))
  }

  @Test
  fun `microsoft copilot is reachable when picked, a missing cli is not`() {
    assertEquals(copilot, AgentRegistry.choose(AgentChoice.Fixed(copilot), preferred = null, installed = emptyList()))
    assertNull(AgentRegistry.choose(AgentChoice.Fixed(AgentKind.CLAUDE), preferred = null, installed = emptyList()))
  }

  @Test
  fun `every cli kind names its tool and the web service has none`() {
    val tools = AgentKind.entries.mapNotNull { (it.launch as? AgentLaunch.Cli)?.tool }
    assertEquals(CliTool.entries, tools)
    assertEquals(AgentLaunch.WebService, copilot.launch)
  }
}
