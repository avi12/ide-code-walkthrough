package dev.avi.walkthrough.pade

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId
import java.nio.file.Path
import java.time.Instant
import kotlin.io.path.nameWithoutExtension

/** Reads the project's PADE agent conversations and discovery files off disk; parsing is [PadeRecords]. */
internal object PadeSessionRecords {
  private const val COPILOT_SESSIONS = ".copilot/session-state"
  private const val COPILOT_WORKSPACE_FILE = "workspace.yaml"

  /** Every conversation PADE's hook sink recorded (the `agent-model` JSON files) whose agent ran in [projectRoot]. */
  fun fromModelStates(
    directory: Path,
    projectRoot: String,
    stores: AgentStores
  ): List<PadeSessionRecord> =
    PadeFiles.jsonFiles(directory).mapNotNull { file -> fromModelState(file, projectRoot, stores) }

  /** Copilot keeps no model-state file; PADE pins its session to PADE's conversation id, so the id finds its folder. */
  fun copilot(
    home: Path,
    conversationId: SessionId,
    projectRoot: String,
    isCaseInsensitive: Boolean
  ): PadeSessionRecord? {
    val workspace = home.resolve(COPILOT_SESSIONS).resolve(conversationId.value).resolve(COPILOT_WORKSPACE_FILE)
    val cwd = PadeFiles.readSmall(workspace)?.let(PadeRecords::parseCopilotWorkspaceCwd) ?: return null
    val isThisProject = PadePaths.isSame(cwd, projectRoot, isCaseInsensitive)
    return PadeSessionRecord(
      conversationId,
      AgentKind.COPILOT,
      PadeFiles.modifiedAt(workspace)
    ).takeIf { isThisProject }
  }

  /** The discovery files PADE wrote for [projectRoot], each with whether its PADE still runs. */
  fun bridges(
    directory: Path,
    projectRoot: String,
    isWindows: Boolean
  ): List<BridgeCandidate> =
    PadeFiles
      .jsonFiles(directory)
      .mapNotNull { PadeFiles.readSmall(it)?.let(PadeBridgeFiles::parse) }
      .filter { file ->
        val isThisProject = PadePaths.isSame(file.projectRoot, projectRoot, isCaseInsensitive = isWindows)
        isThisProject && PadeBridgeFiles.isBridgeEndpoint(file.endpoint, isWindows = isWindows)
      }.map { file -> BridgeCandidate(file = file, isWriterAlive = PadeProcesses.isPadeAlive(file.processId)) }

  private fun fromModelState(
    file: Path,
    projectRoot: String,
    stores: AgentStores
  ): PadeSessionRecord? {
    val state = PadeFiles.readSmall(file)?.let(PadeRecords::parseModelState) ?: return null
    val transcript = state.transcript?.let(PadeFiles::pathOf) ?: return null
    val lastActive = maxOf(PadeFiles.modifiedAt(file), PadeFiles.modifiedAt(transcript))
    return when (val owner = PadeRecords.ownerOf(transcript.toString(), stores)) {
      is TranscriptOwner.Claude -> {
        val isThisProject = PadeRecords.isClaudeProjectOf(owner.projectName, projectRoot)
        val id = state.agentSession ?: SessionId(file.nameWithoutExtension)
        PadeSessionRecord(id, AgentKind.CLAUDE, lastActive).takeIf { isThisProject }
      }

      TranscriptOwner.Codex -> {
        codex(transcript, projectRoot, lastActive, stores.isCaseInsensitive)
      }

      TranscriptOwner.Unknown -> {
        null
      }
    }
  }

  private fun codex(
    rollout: Path,
    projectRoot: String,
    lastActive: Instant,
    isCaseInsensitive: Boolean
  ): PadeSessionRecord? {
    val meta = PadeFiles.firstLine(rollout)?.let(PadeRecords::parseCodexRollout) ?: return null
    val isResumable = meta.isInteractive && PadePaths.isSame(meta.cwd, projectRoot, isCaseInsensitive)
    return PadeSessionRecord(meta.sessionId, AgentKind.CODEX, lastActive).takeIf { isResumable }
  }
}
