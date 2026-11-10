package dev.avi.walkthrough.pade

import dev.avi.walkthrough.model.SessionId
import java.time.Duration
import java.time.Instant

/** What says this IDE process itself was started by PADE (it says nothing about which project). */
internal enum class LaunchEvidence {
  /** The IDE inherited `PADE_CONVERSATION_ID`: it was started from inside a PADE agent terminal. */
  AGENT_TERMINAL_ENVIRONMENT,

  /** The IDE inherited PADE's own `WEBVIEW2_USER_DATA_FOLDER`: PADE's "open in editor" started it. */
  PADE_APP_ENVIRONMENT,

  /** A PADE executable is among the IDE's live ancestor processes. */
  PADE_ANCESTOR
}

/** A discovery file for this project, with whether the PADE process that wrote it still runs. */
internal data class BridgeCandidate(
  val file: PadeBridgeFile,
  val isWriterAlive: Boolean
)

/** Everything detection looked at, already narrowed to the project. */
internal data class DetectionFacts(
  val bridges: List<BridgeCandidate>,
  val conversationFromEnvironment: SessionId?,
  val launchEvidence: Set<LaunchEvidence>,
  val isPadeRunning: Boolean,
  /** PADE-recorded agent conversations of this project. */
  val records: List<PadeSessionRecord>,
  val now: Instant
)

/** Turns [DetectionFacts] into the one link to use, or null when nothing credibly ties this project to PADE. */
internal object PadeLinkDecision {
  /** PADE keeps a session's model-state file this long; past it nobody resumes the conversation. */
  val RECORD_RETENTION: Duration = Duration.ofDays(14)

  /** With no sign PADE launched this IDE, only a conversation PADE ran this recently counts as "the" session. */
  val RECENT_ACTIVITY: Duration = Duration.ofHours(8)

  fun decide(facts: DetectionFacts): PadeLink? =
    liveBridge(facts)
      ?: environmentConversation(facts)
      ?: staleBridgeConversation(facts)
      ?: newestRecord(facts)

  private fun liveBridge(facts: DetectionFacts): PadeLink.Bridge? {
    val file =
      facts.bridges
        .filter { it.isWriterAlive }
        .maxByOrNull { it.file.updatedAt }
        ?.file ?: return null
    return PadeLink.Bridge(
      endpoint = file.endpoint,
      token = file.token,
      padeSessionId = file.session,
      agent = file.agent
    )
  }

  private fun environmentConversation(facts: DetectionFacts): PadeLink.Resume? {
    val id = facts.conversationFromEnvironment ?: return null
    val record = facts.records.firstOrNull { it.conversationId == id } ?: return null
    return PadeLink.Resume(conversationId = record.conversationId, agent = record.agent)
  }

  private fun staleBridgeConversation(facts: DetectionFacts): PadeLink.Resume? {
    val oldest = facts.now - RECORD_RETENTION
    val file =
      facts.bridges
        .filter { !it.isWriterAlive && it.file.updatedAt.isAfter(oldest) }
        .maxByOrNull { it.file.updatedAt }
        ?.file ?: return null
    val conversationId = file.conversationId ?: return null
    val agent = file.agent ?: return null
    return PadeLink.Resume(conversationId = conversationId, agent = agent)
  }

  private fun newestRecord(facts: DetectionFacts): PadeLink.Resume? {
    val isLaunchedByPade = facts.launchEvidence.isNotEmpty()
    val window =
      when {
        isLaunchedByPade -> RECORD_RETENTION
        facts.isPadeRunning -> RECENT_ACTIVITY
        else -> return null
      }
    val oldest = facts.now - window
    val record =
      facts.records
        .filter { it.lastActive.isAfter(oldest) }
        .maxByOrNull { it.lastActive } ?: return null
    return PadeLink.Resume(conversationId = record.conversationId, agent = record.agent)
  }
}
