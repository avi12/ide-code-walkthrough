package dev.avi.walkthrough.agent

import com.intellij.openapi.util.SystemInfo

/** What the chat offers: each installed CLI, plus Microsoft Copilot where Windows 10 or 11 signs the user in. */
internal object OfferedAgents {
  fun here() = of(installed = AgentRegistry.installed(), isWindows10OrNewer = SystemInfo.isWin10OrNewer)

  fun of(
    installed: List<AgentKind>,
    isWindows10OrNewer: Boolean
  ): List<AgentKind> =
    if (isWindows10OrNewer) {
      installed + AgentKind.MICROSOFT_COPILOT
    } else {
      installed
    }
}
