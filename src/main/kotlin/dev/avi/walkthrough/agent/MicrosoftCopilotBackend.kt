package dev.avi.walkthrough.agent

import com.intellij.openapi.application.ApplicationManager
import dev.avi.walkthrough.tts.MsalRuntimeTokenSource
import dev.avi.walkthrough.tts.TokenResult
import java.net.http.HttpClient
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Microsoft Copilot (copilot.com, the consumer chat; not GitHub Copilot) as an agent: it cannot read the project, so
 * [TextToolAgent] runs the read-only tools for it, and each message goes to the copilot.com chat hub as the personal
 * Microsoft account Windows is signed in to (a token from the MSAL helper). The anonymous guest chat at
 * copilot.microsoft.com no longer answers text, so there is no signed-out route.
 */
internal class MicrosoftCopilotBackend(
  override val kind: AgentKind
) : AgentBackend {
  override fun start(
    request: AgentRequest,
    listener: AgentListener
  ): AgentRun {
    val run = MicrosoftCopilotRun(serviceName = kind.displayName, request = request, listener = listener)
    ApplicationManager.getApplication().executeOnPooledThread { run.execute() }
    return run
  }
}

/** What outlives a run: the token, the spent-allowance pause and the conversations follow-ups replay. */
internal object MicrosoftCopilot {
  private val TOKEN_LIFETIME: Duration = Duration.ofMinutes(20)
  private val TIMEOUT: Duration = Duration.ofSeconds(30)
  private val ANSWER_TIMEOUT: Duration = Duration.ofMinutes(4)

  val tokens by lazy {
    CachedTokenSource(
      MsalRuntimeTokenSource(clientId = CopilotHubProtocol.CLIENT_ID, scope = CopilotHubProtocol.SCOPE),
      lifetime = TOKEN_LIFETIME
    )
  }
  val allowance = AllowanceGate()
  val conversations = ConversationMemory()
  private val client: HttpClient by lazy { HttpClient.newBuilder().connectTimeout(TIMEOUT).build() }

  fun socket() = CopilotHubSocket(client = client, timeout = TIMEOUT, answerTimeout = ANSWER_TIMEOUT)
}

/** Sends one message through the hub: skips it while the allowance is spent, retries once with a fresh token. */
internal class MicrosoftCopilotTransport(
  private val socket: CopilotHubSocket,
  private val tokens: CachedTokenSource,
  private val allowance: AllowanceGate
) : ChatTransport {
  override fun ask(prompt: String): ChatReply {
    allowance.spentUntil()?.let { return ChatReply.Failed(spent(it)) }
    repeat(ATTEMPTS) { attempt ->
      val token =
        when (val result = tokens.acquire()) {
          is TokenResult.Acquired -> result.token
          is TokenResult.Unavailable -> return ChatReply.Failed(SIGN_IN + result.reason)
        }
      when (val outcome = socket.chat(token = token, prompt = prompt)) {
        is HubOutcome.Answered -> {
          if (outcome.remainingAllowance == 0) {
            allowance.spend(resetAt = null)
          }
          return ChatReply.Answered(text = outcome.text, conversation = outcome.conversation)
        }

        is HubOutcome.AllowanceSpent -> {
          allowance.spend(outcome.resetAt)
          return ChatReply.Failed(spent(outcome.resetAt))
        }

        HubOutcome.TokenRefused -> {
          tokens.invalidate()
          if (attempt == ATTEMPTS - 1) {
            return ChatReply.Failed("The Copilot hub refused the account's token")
          }
        }

        is HubOutcome.Failed -> {
          return ChatReply.Failed(outcome.reason)
        }

        HubOutcome.Cancelled -> {
          return ChatReply.Failed(RunTranscript.CANCELLED)
        }
      }
    }
    return ChatReply.Failed("The Copilot hub refused the account's token")
  }

  private fun spent(resetAt: Instant?): String {
    val until = resetAt?.let { " until ${TIME_FORMAT.format(it)}" } ?: " for now"
    return "Microsoft Copilot's free daily allowance (50 messages) is used up$until"
  }

  private companion object {
    const val ATTEMPTS = 2
    const val SIGN_IN =
      "Microsoft Copilot needs the personal Microsoft account Windows is signed in to, and Git for Windows: "
    val TIME_FORMAT: DateTimeFormatter =
      DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT).withZone(ZoneId.systemDefault())
  }
}

private class MicrosoftCopilotRun(
  private val serviceName: String,
  private val request: AgentRequest,
  private val listener: AgentListener
) : AgentRun {
  private val isCancelled = AtomicBoolean(false)
  private val socket = MicrosoftCopilot.socket()

  override fun cancel() {
    isCancelled.set(true)
    socket.cancel()
  }

  fun execute() {
    val transport =
      MicrosoftCopilotTransport(
        socket = socket,
        tokens = MicrosoftCopilot.tokens,
        allowance = MicrosoftCopilot.allowance
      )
    val agent =
      TextToolAgent(
        serviceName = serviceName,
        transport = transport,
        tools = ProjectTools(request.projectRoot)::run,
        isCancelled = isCancelled::get
      )
    val task = MicrosoftCopilot.conversations.withHistory(id = request.resumeSessionId, prompt = request.prompt)
    agent.run(task = task, session = request.resumeSessionId) { events -> events.forEach(::deliver) }
  }

  private fun deliver(event: AgentEvent) {
    if (event is AgentEvent.Finished) {
      event.sessionId?.let {
        MicrosoftCopilot.conversations.remember(id = it, request = request.prompt, answer = event.text)
      }
    }
    listener.onEvent(event)
  }
}
