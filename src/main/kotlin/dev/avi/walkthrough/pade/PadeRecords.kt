package dev.avi.walkthrough.pade

import com.google.gson.JsonElement
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId
import java.time.Instant

/**
 * What PADE's hook sink recorded about one agent session, in `<PADE data>/agent-model/<PADE conversation id>.json`
 * (`agents/running_model.rs`, `SessionState`). Only the fields that locate the conversation are read.
 */
internal data class PadeModelState(
  val transcript: String?,
  val agentSession: SessionId?
)

/** Which agent's store a transcript path lies in, and for Claude the project folder it sits under. */
internal sealed interface TranscriptOwner {
  data class Claude(
    val projectName: String
  ) : TranscriptOwner

  data object Codex : TranscriptOwner

  data object Unknown : TranscriptOwner
}

/** The `session_meta` first line of a Codex rollout. A `codex exec` oneshot is not interactive and never resumed. */
internal data class CodexRollout(
  val sessionId: SessionId,
  val cwd: String,
  val isInteractive: Boolean
)

/** One PADE agent conversation known to belong to the project, ready to resume. */
internal data class PadeSessionRecord(
  val conversationId: SessionId,
  val agent: AgentKind,
  val lastActive: Instant
)

/** The roots the agents keep their transcripts under, as the running user has them. */
internal data class AgentStores(
  val claudeProjects: String,
  val codexSessions: String,
  val isCaseInsensitive: Boolean
)

/** Parsing of the files PADE and the agents leave on disk. Pure: callers read the files. */
internal object PadeRecords {
  private const val TRANSCRIPT = "transcript"
  private const val AGENT_SESSION = "agentSession"
  private const val PAYLOAD = "payload"
  private const val ID = "id"
  private const val SESSION_ID = "session_id"
  private const val CWD = "cwd"
  private const val SOURCE = "source"
  private const val EXEC_SOURCE = "exec"
  private const val COPILOT_CWD_KEY = "cwd:"
  private const val YAML_QUOTES = "\"'"

  fun parseModelState(text: String): PadeModelState? {
    val json = parseObject(text) ?: return null
    return PadeModelState(
      transcript = json.string(TRANSCRIPT),
      agentSession = json.string(AGENT_SESSION)?.let(::SessionId)
    )
  }

  fun ownerOf(
    transcript: String,
    stores: AgentStores
  ): TranscriptOwner {
    val path = PadePaths.comparable(transcript, stores.isCaseInsensitive)
    val claudeRoot = PadePaths.comparable(stores.claudeProjects, stores.isCaseInsensitive) + "/"
    val codexRoot = PadePaths.comparable(stores.codexSessions, stores.isCaseInsensitive) + "/"
    if (path.startsWith(codexRoot)) {
      return TranscriptOwner.Codex
    }
    if (!path.startsWith(claudeRoot)) {
      return TranscriptOwner.Unknown
    }
    val projectName = path.removePrefix(claudeRoot).substringBefore('/')
    val isProjectFile = path.removePrefix(claudeRoot).contains('/') && projectName.isNotEmpty()
    if (!isProjectFile) {
      return TranscriptOwner.Unknown
    }
    return TranscriptOwner.Claude(projectName)
  }

  /** Whether a Claude project folder name (as [ownerOf] read it, maybe lowercased) is [projectRoot]'s. */
  fun isClaudeProjectOf(
    projectName: String,
    projectRoot: String
  ) = PadePaths.claudeProjectName(projectRoot).equals(projectName, ignoreCase = true)

  fun parseCodexRollout(firstLine: String): CodexRollout? {
    val payload = parseObject(firstLine)?.get(PAYLOAD)?.takeIf { it.isJsonObject }?.asJsonObject ?: return null
    val id = payload.string(ID) ?: payload.string(SESSION_ID) ?: return null
    val cwd = payload.string(CWD) ?: return null
    val isOneshot = payload.string(SOURCE) == EXEC_SOURCE
    return CodexRollout(sessionId = SessionId(id), cwd = cwd, isInteractive = !isOneshot)
  }

  /** The `cwd:` of a Copilot `session-state/<id>/workspace.yaml`. */
  fun parseCopilotWorkspaceCwd(yaml: String): String? =
    yaml
      .lineSequence()
      .firstOrNull { it.startsWith(COPILOT_CWD_KEY) }
      ?.removePrefix(COPILOT_CWD_KEY)
      ?.trim()
      ?.trim { it in YAML_QUOTES }
      ?.takeIf { it.isNotEmpty() }

  internal fun parseObject(text: String): JsonObject? =
    try {
      JsonParser.parseString(text).takeIf { it.isJsonObject }?.asJsonObject
    } catch (_: JsonParseException) {
      null
    }

  internal fun JsonObject.string(key: String): String? =
    get(key)?.takeIf { it.isStringPrimitive() }?.asString?.takeIf { it.isNotBlank() }

  internal fun JsonObject.long(key: String): Long? =
    get(key)
      ?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isNumber }
      ?.asNumber
      ?.toString()
      ?.toLongOrNull()

  private fun JsonElement.isStringPrimitive() = isJsonPrimitive && asJsonPrimitive.isString
}
