package dev.avi.walkthrough.pade

import com.google.gson.JsonObject
import dev.avi.walkthrough.pade.PadeRecords.long
import dev.avi.walkthrough.pade.PadeRecords.string

/** How PADE answered the handshake. */
internal sealed interface PadeGreeting {
  data object Welcome : PadeGreeting

  data class VersionMismatch(
    val protocolVersion: Int
  ) : PadeGreeting

  data object Unreadable : PadeGreeting
}

/** Why PADE refused a submit (the `reason` of a `failed` reply), a closed set frozen with protocol version 1. */
internal enum class PadeFailureReason(
  val wireName: String,
  val description: String
) {
  TOO_LARGE("tooLarge", "the reply is too long for PADE"),
  INVALID_TEXT("invalidText", "PADE refused the reply's text"),
  NOT_DELIVERED("notDelivered", "PADE could not type the reply into the session"),
  UNKNOWN("unknown", "PADE failed");

  companion object {
    fun byWireName(name: String?) = entries.firstOrNull { it.wireName == name } ?: UNKNOWN
  }
}

/**
 * The IDE bridge wire, version 1: newline-delimited UTF-8 JSON, one connection per submit. The handshake
 * (`hello` / `welcome` / `versionMismatch`) is frozen across versions; a wrong token gets no answer, PADE just closes.
 */
internal object PadeBridgeProtocol {
  const val PROTOCOL_VERSION = 1

  /** The discovery file's and the handshake's version field. */
  const val PROTOCOL_VERSION_FIELD = "protocolVersion"

  /** The longest reply text PADE accepts, in UTF-8 bytes. */
  const val MAXIMUM_TEXT_BYTES = 64 * 1024

  /** The longest line either side sends (a full-size text JSON-escaped still fits). */
  const val MAXIMUM_LINE_BYTES = 512 * 1024

  private const val TYPE = "type"
  private const val TOKEN = "token"
  private const val REQUEST_ID = "requestId"
  private const val SESSION_ID = "sessionId"
  private const val TEXT = "text"
  private const val REASON = "reason"
  private const val HELLO = "hello"
  private const val WELCOME = "welcome"
  private const val VERSION_MISMATCH = "versionMismatch"
  private const val SUBMIT = "submit"
  private const val DELIVERED = "delivered"
  private const val SESSION_GONE = "sessionGone"
  private const val FAILED = "failed"
  private const val LINE_FEED = '\n'
  private const val TAB = '\t'
  private const val CARRIAGE_RETURN_LINE_FEED = "\r\n"
  private const val CARRIAGE_RETURN = "\r"

  fun helloLine(token: PadeToken) =
    line {
      addProperty(TYPE, HELLO)
      addProperty(PROTOCOL_VERSION_FIELD, PROTOCOL_VERSION)
      addProperty(TOKEN, token.value)
    }

  fun submitLine(
    requestId: Long,
    session: PadeSessionId,
    text: String
  ) = line {
    addProperty(TYPE, SUBMIT)
    addProperty(REQUEST_ID, requestId)
    addProperty(SESSION_ID, session.value)
    addProperty(TEXT, text)
  }

  fun parseGreeting(line: String): PadeGreeting {
    val json = PadeRecords.parseObject(line) ?: return PadeGreeting.Unreadable
    val version = json.long(PROTOCOL_VERSION_FIELD)?.toInt()
    return when (json.string(TYPE)) {
      WELCOME -> PadeGreeting.Welcome.takeIf { version == PROTOCOL_VERSION } ?: PadeGreeting.Unreadable
      VERSION_MISMATCH -> version?.let(PadeGreeting::VersionMismatch) ?: PadeGreeting.Unreadable
      else -> PadeGreeting.Unreadable
    }
  }

  /** PADE's answer to the submit [requestId]; a line for another request or of another shape is a protocol failure. */
  fun parseSubmitReply(
    line: String,
    requestId: Long
  ): PadeReplyOutcome {
    val json = PadeRecords.parseObject(line) ?: return PadeReplyOutcome.Failed("PADE sent an unreadable reply")
    val isOurRequest = json.long(REQUEST_ID) == requestId
    if (!isOurRequest) {
      return PadeReplyOutcome.Failed("PADE answered another request")
    }
    return when (json.string(TYPE)) {
      DELIVERED -> PadeReplyOutcome.Delivered
      SESSION_GONE -> PadeReplyOutcome.SessionGone
      FAILED -> PadeReplyOutcome.Failed(PadeFailureReason.byWireName(json.string(REASON)).description)
      else -> PadeReplyOutcome.Failed("PADE sent an unknown reply")
    }
  }

  /**
   * The text as PADE accepts it: line endings as `\n`, and no control character but newline and tab, so a reply can
   * never end PADE's bracketed paste early or type a key sequence into the agent.
   */
  fun sanitize(text: String): String =
    text
      .replace(CARRIAGE_RETURN_LINE_FEED, LINE_FEED.toString())
      .replace(CARRIAGE_RETURN, LINE_FEED.toString())
      .filter { character -> character == LINE_FEED || character == TAB || !character.isISOControl() }
      .trim()

  fun isWithinSizeLimit(text: String) = text.toByteArray(Charsets.UTF_8).size <= MAXIMUM_TEXT_BYTES

  private fun line(build: JsonObject.() -> Unit) = JsonObject().apply(build).toString() + LINE_FEED
}
