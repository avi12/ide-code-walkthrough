package dev.avi.walkthrough.agent

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import dev.avi.walkthrough.model.SessionId
import dev.avi.walkthrough.tts.AccessToken
import java.net.URI
import java.net.URLEncoder
import java.time.Instant
import java.time.OffsetDateTime
import java.time.format.DateTimeParseException
import java.util.UUID

/** How a `chat` call on the Copilot hub ended. */
internal sealed interface HubOutcome {
  /** [remainingAllowance] is how many of the day's free messages are left, when the hub says. */
  data class Answered(
    val text: String,
    val conversation: SessionId?,
    val remainingAllowance: Int?
  ) : HubOutcome

  /** The day's free messages are used up until [resetAt] (null when the hub does not say). */
  data class AllowanceSpent(
    val resetAt: Instant?
  ) : HubOutcome

  /** The hub turned the token away at the handshake: it is stale or for the wrong scope. */
  data object TokenRefused : HubOutcome

  data class Failed(
    val reason: String
  ) : HubOutcome

  data object Cancelled : HubOutcome
}

/** What one SignalR record from the hub means. */
internal sealed interface HubFrame {
  /** `{}`: the hub took the handshake, so the call can go. */
  data object HandshakeAccepted : HubFrame

  data class Result(
    val outcome: HubOutcome
  ) : HubFrame

  /** The call or the connection ended without a result. */
  data class Ended(
    val reason: String
  ) : HubFrame

  /** Progress updates, pings and the rest: nothing to act on. */
  data object Other : HubFrame
}

/**
 * The SignalR JSON protocol of the Microsoft 365 chat hub that copilot.com opens (`substrate.office.com`), as PADE
 * speaks it: a handshake, one `chat` invocation per connection, and its result. Every record ends with U+001E.
 */
internal object CopilotHubProtocol {
  const val ORIGIN = "https://copilot.com"
  const val USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/157.0.0.0 Safari/537.36 Edg/157.0.0.0"
  const val RECORD_END = '\u001E'

  /** The nested app copilot.com brokers, and the scope its chat hub takes, for the Windows MSAL helper. */
  const val CLIENT_ID = "c0ab8ce9-e9a0-42e7-b064-33d422df41f1"
  const val SCOPE = "https://substrate.office.com/sydney/v2/.default"

  private const val HUB = "wss://substrate.office.com/m365Copilot/Chathub/"
  private const val TYPE_INVOCATION = 4
  private const val TYPE_UPDATE = 1
  private const val TYPE_RESULT = 2
  private const val TYPE_COMPLETION = 3
  private const val TYPE_PING = 6
  private const val TYPE_CLOSE = 7
  private const val SUCCESS = "Success"
  private const val OUT_OF_CREDITS = "OutOfCredits"

  /** The parameters after the token are required: without them the upgrade fails. */
  private val FIXED_PARAMETERS =
    listOf(
      "source" to "\"officeweb\"",
      "product" to "Office",
      "agentHost" to "Bizchat.FullScreen",
      "licenseType" to "Free",
      "isEdu" to "false",
      "agent" to "web",
      "scenario" to "OfficeWebFreeConsumerCopilot"
    )

  /** The ids one `chat` call carries; [conversation] names the chat it starts in the account's history. */
  data class CallIds(
    val session: String,
    val conversation: String
  ) {
    companion object {
      fun create() = CallIds(session = hexId(), conversation = UUID.randomUUID().toString())

      private fun hexId() = UUID.randomUUID().toString().replace("-", "")
    }
  }

  fun chatUri(
    ids: CallIds,
    token: AccessToken
  ): URI {
    val parameters =
      listOf(
        "chatsessionid" to ids.session,
        "clientrequestid" to ids.session,
        "X-SessionId" to UUID.randomUUID().toString(),
        "ConversationId" to ids.conversation,
        "access_token" to token.value
      ) + FIXED_PARAMETERS
    val query = parameters.joinToString("&") { (name, value) -> "$name=${URLEncoder.encode(value, Charsets.UTF_8)}" }
    return URI.create("$HUB?$query")
  }

  val handshake: String by lazy {
    record(
      JsonObject().apply {
        addProperty("protocol", "json")
        addProperty("version", 1)
      }
    )
  }

  val ping: String by lazy { record(JsonObject().apply { addProperty("type", TYPE_PING) }) }

  /** The least the hub accepts: no plugins (so no web search), one new conversation. */
  fun chatCall(
    ids: CallIds,
    prompt: String
  ): String {
    val message =
      JsonObject().apply {
        addProperty("author", "user")
        addProperty("inputMethod", "Keyboard")
        addProperty("text", prompt)
        addProperty("requestId", ids.session)
        addProperty("locale", "en-us")
        addProperty("messageType", "Chat")
        addProperty("experienceType", "Default")
        add("adaptiveCards", JsonArray())
      }
    val argument =
      JsonObject().apply {
        addProperty("source", "officeweb")
        listOf("clientCorrelationId", "sessionId", "requestId", "traceId").forEach { addProperty(it, ids.session) }
        addProperty("isStartOfSession", true)
        add("optionsSets", strings("enable_msa_user"))
        addProperty("streamingMode", "ConciseWithPadding")
        add("options", JsonObject())
        add("extraExtensionParameters", JsonObject())
        add("allowedMessageTypes", strings("Chat", "Progress", "EndOfRequest"))
        add("sliceIds", JsonArray())
        add("threadLevelGptId", JsonObject())
        add("message", message)
        add("plugins", JsonArray())
        addProperty("tone", "Magic")
        addProperty("disconnectBehavior", "continue")
      }
    val call =
      JsonObject().apply {
        add("arguments", JsonArray().apply { add(argument) })
        addProperty("invocationId", "0")
        addProperty("target", "chat")
        addProperty("type", TYPE_INVOCATION)
      }
    return record(call)
  }

  /** One WebSocket text message may hold several records. */
  fun frames(message: String): List<HubFrame> = message.split(RECORD_END).filter { it.isNotBlank() }.map(::frame)

  private fun frame(record: String): HubFrame {
    val json =
      try {
        JsonParser.parseString(record) as? JsonObject
      } catch (ignored: JsonParseException) {
        null
      } ?: return HubFrame.Other
    if (json.size() == 0) {
      return HubFrame.HandshakeAccepted
    }
    return when (json.wholeNumber("type")) {
      TYPE_RESULT -> HubFrame.Result(outcome(json))
      TYPE_COMPLETION -> HubFrame.Ended(json.string("error") ?: "The chat call ended without an answer")
      TYPE_CLOSE -> HubFrame.Ended(json.string("error") ?: "The hub closed the connection")
      TYPE_UPDATE, TYPE_PING -> HubFrame.Other
      else -> json.string("error")?.let { HubFrame.Ended(it) } ?: HubFrame.Other
    }
  }

  /** The answer is the last bot message with text and no `messageType` (the typed ones are hints and progress). */
  fun outcome(result: JsonObject): HubOutcome {
    val item = result.child("item") ?: return HubOutcome.Failed("The hub's result had no item")
    val status = item.child("result")
    val meter = status?.list("meteringInformation")?.firstOrNull()
    val remaining = meter?.wholeNumber("remainingAllowance")
    val isSpent = status?.string("value") == OUT_OF_CREDITS || meter?.boolean("hasAccess") == false
    if (isSpent) {
      return HubOutcome.AllowanceSpent(meter?.string("resetAt")?.let(::instant))
    }
    val value = status?.string("value")
    if (value != SUCCESS) {
      val detail = listOfNotNull(value, status?.string("errorCode"), status?.string("message")).joinToString(": ")
      return HubOutcome.Failed("Microsoft Copilot refused the message (${detail.ifEmpty { "no reason given" }})")
    }
    val answer =
      item
        .list("messages")
        .filter(::isAnswerMessage)
        .mapNotNull { it.string("text")?.trim()?.takeIf(String::isNotEmpty) }
        .lastOrNull() ?: return HubOutcome.Failed("Microsoft Copilot answered with no text")
    val conversation = item.string("conversationId")?.let(::SessionId)
    return HubOutcome.Answered(text = answer, conversation = conversation, remainingAllowance = remaining)
  }

  private fun isAnswerMessage(message: JsonObject): Boolean {
    val isBot = message.string("author") == "bot"
    val isTyped = message.has("messageType")
    return isBot && !isTyped
  }

  private fun instant(text: String): Instant? =
    try {
      OffsetDateTime.parse(text).toInstant()
    } catch (ignored: DateTimeParseException) {
      null
    }

  private fun strings(vararg values: String) = JsonArray().apply { values.forEach { add(it) } }

  private fun record(json: JsonObject) = "$json$RECORD_END"
}
