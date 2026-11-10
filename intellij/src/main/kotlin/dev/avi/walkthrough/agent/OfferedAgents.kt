package dev.avi.walkthrough.agent

import com.intellij.openapi.util.SystemInfo
import dev.avi.walkthrough.agent.api.ApiAvailability
import dev.avi.walkthrough.agent.api.ApiProvider

/**
 * What the chat offers: each installed CLI, Microsoft Copilot where Windows 10 or 11 signs the user in, and each API
 * agent that is configured. Reads the password safe: call off the EDT.
 */
internal object OfferedAgents {
  fun here() =
    of(
      installed = AgentRegistry.installed(),
      isWindows10OrNewer = SystemInfo.isWin10OrNewer,
      isApiOffered = ApiAvailability::isOffered
    )

  fun of(
    installed: List<AgentKind>,
    isWindows10OrNewer: Boolean,
    isApiOffered: (ApiProvider) -> Boolean
  ): List<AgentKind> {
    val web =
      AgentKind.MICROSOFT_COPILOT
        .takeIf { isWindows10OrNewer }
        ?.let(::listOf)
        .orEmpty()
    val apis =
      AgentKind.entries.filter { kind ->
        val launch = kind.launch
        launch is AgentLaunch.Api && isApiOffered(launch.provider)
      }
    return installed + web + apis
  }
}
