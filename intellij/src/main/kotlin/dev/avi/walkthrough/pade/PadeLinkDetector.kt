package dev.avi.walkthrough.pade

import com.intellij.openapi.util.SystemInfo
import com.intellij.util.SystemProperties
import dev.avi.walkthrough.model.SessionId
import java.nio.file.Path
import java.time.Instant

/**
 * Decides whether this IDE was opened through PADE for [detect]'s project, and which PADE agent session a reply goes
 * to. Gathers PADE's IDE-bridge discovery files, the IDE's inherited environment and ancestry, and PADE's per-session
 * model-state records; the decision itself is [PadeLinkDecision].
 */
internal object PadeLinkDetector {
  private const val CONVERSATION_VARIABLE = "PADE_CONVERSATION_ID"
  private const val WEBVIEW_FOLDER_VARIABLE = "WEBVIEW2_USER_DATA_FOLDER"
  private const val LOCAL_APP_DATA_VARIABLE = "LOCALAPPDATA"
  private const val CLAUDE_CONFIG_VARIABLE = "CLAUDE_CONFIG_DIR"
  private const val CODEX_HOME_VARIABLE = "CODEX_HOME"
  private const val PADE_WINDOWS_FOLDER = "pade"
  private const val PADE_UNIX_FOLDER = ".pade"
  private const val BRIDGE_FOLDER = "ide-bridge"
  private const val MODEL_STATE_FOLDER = "agent-model"
  private const val WEBVIEW_FOLDER = "webview2"

  private val isWindows = SystemInfo.isWindows
  private val home: Path = Path.of(SystemProperties.getUserHome())

  /** Blocking (reads a few small files and the process list); call it off the UI thread. */
  fun detect(projectRoot: Path): PadeLink? = PadeLinkDecision.decide(facts(projectRoot, System.getenv()))

  /** Where PADE writes its per-project discovery files; watch it to notice a bridge appearing after [detect]. */
  fun bridgeDirectory(): Path? = padeDataDirectory(System.getenv())?.resolve(BRIDGE_FOLDER)

  internal fun facts(
    projectRoot: Path,
    environment: Map<String, String>
  ): DetectionFacts {
    val root = projectRoot.toAbsolutePath().normalize().toString()
    val padeData = padeDataDirectory(environment)
    val conversationFromEnvironment = environment[CONVERSATION_VARIABLE]?.takeIf { it.isNotBlank() }?.let(::SessionId)
    val modelStateRecords =
      padeData
        ?.let { PadeSessionRecords.fromModelStates(it.resolve(MODEL_STATE_FOLDER), root, agentStores(environment)) }
        .orEmpty()
    val copilotRecord =
      conversationFromEnvironment?.let {
        PadeSessionRecords.copilot(home = home, conversationId = it, projectRoot = root, isCaseInsensitive = isWindows)
      }
    return DetectionFacts(
      bridges =
        padeData
          ?.let { PadeSessionRecords.bridges(it.resolve(BRIDGE_FOLDER), root, isWindows = isWindows) }
          .orEmpty(),
      conversationFromEnvironment = conversationFromEnvironment,
      launchEvidence = launchEvidence(environment, padeData),
      isPadeRunning = PadeProcesses.isPadeRunning(),
      records = modelStateRecords + listOfNotNull(copilotRecord),
      now = Instant.now()
    )
  }

  private fun padeDataDirectory(environment: Map<String, String>): Path? {
    if (!isWindows) {
      return home.resolve(PADE_UNIX_FOLDER)
    }
    return environment[LOCAL_APP_DATA_VARIABLE]?.let { Path.of(it, PADE_WINDOWS_FOLDER) }
  }

  private fun agentStores(environment: Map<String, String>): AgentStores {
    val claude = environment[CLAUDE_CONFIG_VARIABLE]?.let(PadeFiles::pathOf) ?: home.resolve(".claude")
    val codex = environment[CODEX_HOME_VARIABLE]?.let(PadeFiles::pathOf) ?: home.resolve(".codex")
    return AgentStores(
      claudeProjects = claude.resolve("projects").toString(),
      codexSessions = codex.resolve("sessions").toString(),
      isCaseInsensitive = isWindows
    )
  }

  private fun launchEvidence(
    environment: Map<String, String>,
    padeData: Path?
  ): Set<LaunchEvidence> {
    val hasConversation = !environment[CONVERSATION_VARIABLE].isNullOrBlank()
    val hasPadeWebview = isInside(environment[WEBVIEW_FOLDER_VARIABLE], padeData?.resolve(WEBVIEW_FOLDER))
    val hasPadeAncestor = PadeProcesses.hasPadeAncestor()
    return buildSet {
      if (hasConversation) {
        add(LaunchEvidence.AGENT_TERMINAL_ENVIRONMENT)
      }
      if (hasPadeWebview) {
        add(LaunchEvidence.PADE_APP_ENVIRONMENT)
      }
      if (hasPadeAncestor) {
        add(LaunchEvidence.PADE_ANCESTOR)
      }
    }
  }

  private fun isInside(
    path: String?,
    folder: Path?
  ): Boolean {
    if (path == null || folder == null) {
      return false
    }
    val folderPrefix = PadePaths.comparable(folder.toString(), isCaseInsensitive = isWindows) + "/"
    return PadePaths.comparable(path, isCaseInsensitive = isWindows).startsWith(folderPrefix)
  }
}
