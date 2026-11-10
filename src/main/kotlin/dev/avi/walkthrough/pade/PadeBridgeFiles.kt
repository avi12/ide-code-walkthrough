package dev.avi.walkthrough.pade

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId
import dev.avi.walkthrough.pade.PadeRecords.long
import dev.avi.walkthrough.pade.PadeRecords.string
import java.time.Instant

/**
 * The discovery file PADE writes per project while it offers the IDE bridge
 * (`<PADE data>/ide-bridge/<name>-<digest>.json`, see `docs/HANDOFF-pade-ide-bridge.md`).
 */
internal data class PadeBridgeFile(
  val projectRoot: String,
  val endpoint: PadeEndpoint,
  val token: PadeToken,
  val processId: Long,
  val session: PadeSessionId,
  val agent: AgentKind?,
  val conversationId: SessionId?,
  val updatedAt: Instant
)

/** Parsing and vetting of [PadeBridgeFile]s. Pure. */
internal object PadeBridgeFiles {
  /** The pipe-name prefix PADE's bridge endpoints carry on Windows; nothing else is ever connected to. */
  const val WINDOWS_ENDPOINT_PREFIX = """\\.\pipe\pade-ide-bridge-"""

  private const val UNIX_ROOT = "/"
  private const val PROJECT_ROOT = "projectRoot"
  private const val ENDPOINT = "endpoint"
  private const val TOKEN = "token"
  private const val PROCESS_ID = "processId"
  private const val SESSION = "session"
  private const val ID = "id"
  private const val AGENT = "agent"
  private const val CONVERSATION_ID = "conversationId"
  private const val UPDATED_AT = "updatedAt"

  /** The file, or null when it is unreadable, of another protocol version, or missing a required field. */
  fun parse(text: String): PadeBridgeFile? {
    val json = PadeRecords.parseObject(text) ?: return null
    val isOurVersion =
      json.long(PadeBridgeProtocol.PROTOCOL_VERSION_FIELD) == PadeBridgeProtocol.PROTOCOL_VERSION.toLong()
    val session = json.get(SESSION)?.takeIf { it.isJsonObject }?.asJsonObject
    val projectRoot = json.string(PROJECT_ROOT)
    val endpoint = json.string(ENDPOINT)
    val token = json.string(TOKEN)
    val processId = json.long(PROCESS_ID)
    val sessionId = session?.string(ID)
    val isComplete =
      isOurVersion && projectRoot != null && endpoint != null && token != null && processId != null &&
        sessionId != null
    if (!isComplete) {
      return null
    }
    return PadeBridgeFile(
      projectRoot = projectRoot,
      endpoint = PadeEndpoint(endpoint),
      token = PadeToken(token),
      processId = processId,
      session = PadeSessionId(sessionId),
      agent = session.string(AGENT)?.let(AgentKind::byId),
      conversationId = session.string(CONVERSATION_ID)?.let(::SessionId),
      updatedAt = Instant.ofEpochMilli(json.long(UPDATED_AT) ?: 0)
    )
  }

  /** Whether [endpoint] is one PADE's bridge creates: its own pipe-name prefix on Windows, a socket path elsewhere. */
  fun isBridgeEndpoint(
    endpoint: PadeEndpoint,
    isWindows: Boolean
  ): Boolean {
    val name = endpoint.value
    if (!isWindows) {
      return name.startsWith(UNIX_ROOT)
    }
    val suffix = name.removePrefix(WINDOWS_ENDPOINT_PREFIX)
    return name.startsWith(WINDOWS_ENDPOINT_PREFIX) && suffix.isNotEmpty() && suffix.all { it.isLetterOrDigit() }
  }
}
