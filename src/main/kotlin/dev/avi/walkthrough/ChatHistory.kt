package dev.avi.walkthrough

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.recents.RecentChats

/** Brings a chat kept in the recents back: its turns, its agent and the agent session to continue it with. */
internal class ChatHistory(
  private val project: Project,
  private val store: SessionStore,
  private val conversation: AgentConversation
) {
  fun open(id: ChatId) {
    val chat = RecentChats.get(project).find(id) ?: return
    chat.agent?.let { Settings.get().agent = AgentChoice.Fixed(it) }
    conversation.resume(chat.sessionId)
    store.load(chat.id, chat.turns)
    ApplicationManager.getApplication().executeOnPooledThread { conversation.refreshAgent() }
  }
}
