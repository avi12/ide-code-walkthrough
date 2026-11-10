package dev.avi.walkthrough.pade

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId

/** How a reply reaches the PADE session this IDE was opened from. */
internal sealed interface PadeLink {
  val agent: AgentKind?

  /** PADE exposes its IDE bridge: the reply is typed into the live agent terminal PADE shows. */
  data class Bridge(
    val endpoint: PadeEndpoint,
    val token: PadeToken,
    val padeSessionId: PadeSessionId,
    override val agent: AgentKind?
  ) : PadeLink

  /** No bridge, but the PADE agent's conversation is known: the reply resumes it headlessly. */
  data class Resume(
    val conversationId: SessionId,
    override val agent: AgentKind
  ) : PadeLink
}

internal sealed interface PadeReplyOutcome {
  data object Delivered : PadeReplyOutcome

  /** PADE closed the session or the app; the plugin falls back to its own chat. */
  data object SessionGone : PadeReplyOutcome

  data class Failed(
    val message: String
  ) : PadeReplyOutcome
}

/** Types a reply into the live PADE session. Blocking; call it off the UI thread. */
internal interface PadeReplier {
  fun send(
    link: PadeLink.Bridge,
    text: String
  ): PadeReplyOutcome
}

/** The named pipe PADE's IDE bridge listens on. */
@JvmInline
internal value class PadeEndpoint(
  val value: String
)

/** The secret PADE hands the IDE so only it can type into the session. */
@JvmInline
internal value class PadeToken(
  val value: String
) {
  override fun toString() = "PadeToken(***)"
}

/** PADE's id for the terminal session (not the agent's conversation id). */
@JvmInline
internal value class PadeSessionId(
  val value: String
)
