package dev.avi.walkthrough.recents

import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.StoragePathMacros
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.SessionId

/** The serialized form; only [RecentChats] reads it. */
internal class RecentEntry {
  var id: String = ""
  var title: String = ""
  var updatedAt: Long = 0
  var agent: String = ""
  var sessionId: String = ""
  var turns: String = ""
}

internal class RecentChatsState {
  var items: MutableList<RecentEntry> = ArrayList()
}

/** The project's finished chats, newest first, kept in the workspace file so they survive a restart. */
@Service(Service.Level.PROJECT)
@State(name = "CodeWalkthroughRecents", storages = [Storage(StoragePathMacros.WORKSPACE_FILE)])
internal class RecentChats : PersistentStateComponent<RecentChatsState> {
  private val lock = Any()
  private var current = RecentChatsState()

  val summaries: List<RecentSummary>
    get() =
      synchronized(lock) {
        current.items.map {
          RecentSummary(ChatId(it.id), it.title, it.updatedAt, AgentKind.byId(it.agent))
        }
      }

  fun find(id: ChatId): RecentChat? {
    val entry = synchronized(lock) { current.items.firstOrNull { it.id == id.value } } ?: return null
    val turns = RecentCodec.decode(entry.turns) ?: return null
    return RecentChat(
      id = id,
      title = entry.title,
      updatedAt = entry.updatedAt,
      agent = AgentKind.byId(entry.agent),
      sessionId = entry.sessionId.ifEmpty { null }?.let(::SessionId),
      turns = turns
    )
  }

  /** Keeps [snapshot]'s chat, replacing its earlier version; a chat nobody answered is not worth keeping. */
  fun record(
    snapshot: SessionSnapshot,
    sessionId: SessionId?
  ) {
    val id = snapshot.chatId ?: return
    val hasAnswer = snapshot.turns.any { it.role == dev.avi.walkthrough.model.Role.AGENT }
    if (!hasAnswer) {
      return
    }
    val entry =
      RecentEntry().apply {
        this.id = id.value
        title = RecentList.titleOf(snapshot.turns)
        updatedAt = System.currentTimeMillis()
        agent = snapshot.agent?.id.orEmpty()
        this.sessionId = sessionId?.value.orEmpty()
        turns = RecentCodec.encode(snapshot.turns)
      }
    synchronized(lock) { current.items = RecentList.upsert(current.items, entry) { ChatId(it.id) }.toMutableList() }
  }

  fun remove(id: ChatId) {
    synchronized(lock) { current.items = current.items.filter { it.id != id.value }.toMutableList() }
  }

  fun clear() {
    synchronized(lock) { current.items = ArrayList() }
  }

  override fun getState() = synchronized(lock) { current }

  override fun loadState(state: RecentChatsState) {
    synchronized(lock) { current = state }
  }

  companion object {
    fun get(project: Project) = project.service<RecentChats>()
  }
}
