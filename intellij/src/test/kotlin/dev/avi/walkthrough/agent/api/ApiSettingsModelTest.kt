package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.OfferedAgents
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ApiSettingsModelTest {
  @Test
  fun `a blank address uses the default, except where there is none`() {
    assertEquals(AddressInput.UseDefault, ApiSettingsModel.parseAddress(ApiProvider.OLLAMA, "  "))
    assertTrue(ApiSettingsModel.parseAddress(ApiProvider.OPENAI_COMPATIBLE, "") is AddressInput.Invalid)
  }

  @Test
  fun `an address must be http or https`() {
    assertTrue(ApiSettingsModel.parseAddress(ApiProvider.OLLAMA, "ftp://x") is AddressInput.Invalid)
    assertEquals(
      AddressInput.Custom(BaseUrl.of("http://box:8080/v1")),
      ApiSettingsModel.parseAddress(ApiProvider.OPENAI_COMPATIBLE, " http://box:8080/v1/ ")
    )
  }

  @Test
  fun `a blank key clears, text becomes a trimmed key`() {
    assertNull(ApiSettingsModel.parseKey("   "))
    assertEquals("abc", ApiSettingsModel.parseKey(" abc ")?.value)
  }

  @Test
  fun `the environment note names the variable`() {
    assertEquals(
      "Using ANTHROPIC_API_KEY from the environment",
      ApiSettingsModel.environmentNote(ApiProvider.ANTHROPIC, isSet = true)
    )
    assertNull(ApiSettingsModel.environmentNote(ApiProvider.OLLAMA, isSet = true))
  }

  @Test
  fun `agent marks`() {
    assertEquals("(local)", ApiSettingsModel.agentMark(ApiProvider.OLLAMA, hasKey = false, hasAddress = true))
    assertEquals("(key set)", ApiSettingsModel.agentMark(ApiProvider.OPENAI, hasKey = true, hasAddress = true))
    assertEquals("(needs key)", ApiSettingsModel.agentMark(ApiProvider.OPENAI, hasKey = false, hasAddress = true))
    assertEquals(
      "(needs address)",
      ApiSettingsModel.agentMark(ApiProvider.OPENAI_COMPATIBLE, hasKey = true, hasAddress = false)
    )
  }

  @Test
  fun `the chat offers only configured API agents`() {
    val offered =
      OfferedAgents.of(installed = emptyList(), isWindows10OrNewer = false) {
        ApiSettingsModel.isOffered(it, hasKey = { it == ApiProvider.OPENAI }, hasAddress = { false })
      }
    assertEquals(listOf(AgentKind.OPENAI_API, AgentKind.OLLAMA, AgentKind.LM_STUDIO), offered)
  }
}
