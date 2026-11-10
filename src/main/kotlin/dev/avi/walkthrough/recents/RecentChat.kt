package dev.avi.walkthrough.recents

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.SessionId

/** A finished chat kept so it can be opened again: its turns, and the agent session to continue it with. */
internal data class RecentChat(
  val id: ChatId,
  val title: String,
  val updatedAt: Long,
  val agent: AgentKind?,
  val sessionId: SessionId?,
  val turns: List<ChatTurn>
)

/** What the recents list shows of a chat; reading it does not need the turns. */
internal data class RecentSummary(
  val id: ChatId,
  val title: String,
  val updatedAt: Long,
  val agent: AgentKind?
)

internal object RecentList {
  const val MAX_CHATS = 30
  private const val MAX_TITLE = 80

  /** [chat] first, replacing its earlier version, the oldest dropped past [MAX_CHATS]. */
  fun <T> upsert(
    list: List<T>,
    chat: T,
    idOf: (T) -> ChatId
  ): List<T> = (listOf(chat) + list.filter { idOf(it) != idOf(chat) }).take(MAX_CHATS)

  /** The first question, on one line. */
  fun titleOf(turns: List<ChatTurn>): String {
    val question = turns.firstOrNull { it.role == Role.USER }?.text.orEmpty()
    val line =
      question
        .lineSequence()
        .firstOrNull { it.isNotBlank() }
        ?.trim()
        .orEmpty()
    val isLong = line.length > MAX_TITLE
    return if (isLong) {
      line.take(MAX_TITLE).trimEnd() + "\u2026"
    } else {
      line.ifEmpty { "Chat" }
    }
  }
}
