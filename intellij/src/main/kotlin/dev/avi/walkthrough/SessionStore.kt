package dev.avi.walkthrough

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.util.messages.Topic
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.ChatId
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.pade.PadeLink

/** Where a reply goes: the plugin's own agent conversation, or the PADE session the IDE was opened from. */
internal enum class ReplyTarget { CHAT, PADE }

/** Everything the chat and the editor show, as one immutable value. */
internal data class SessionSnapshot(
  val turns: List<ChatTurn>,
  val cursor: StepCursor?,
  val isBusy: Boolean,
  val progress: String?,
  val streamingText: String,
  val agent: AgentKind?,
  val offeredAgents: List<AgentKind>,
  val padeLink: PadeLink?,
  val chatId: ChatId? = null
) {
  private fun stepsOf(turn: TurnId) =
    turns
      .firstOrNull { it.id == turn }
      ?.walkthrough
      ?.steps
      .orEmpty()

  val currentStep: WalkthroughStep?
    get() = cursor?.let { stepsOf(it.turn).getOrNull(it.stepIndex) }

  val stepCount
    get() = cursor?.let { stepsOf(it.turn).size } ?: 0

  /** This snapshot reading [target], or unchanged when [target] names no step. */
  fun at(target: StepCursor): SessionSnapshot {
    val isInRange = target.stepIndex in stepsOf(target.turn).indices
    return if (isInRange) {
      copy(cursor = target)
    } else {
      this
    }
  }

  fun movedBy(delta: Int) = cursor?.let { at(it.copy(stepIndex = it.stepIndex + delta)) } ?: this

  companion object {
    val EMPTY = SessionSnapshot(emptyList(), null, false, null, "", null, emptyList(), null)
  }
}

internal fun interface SessionListener {
  fun changed(snapshot: SessionSnapshot)

  companion object {
    @Topic.ProjectLevel
    val TOPIC = Topic.create("Code walkthrough session", SessionListener::class.java)
  }
}

/** Holds the one snapshot, changes it atomically and publishes every change on the EDT. */
internal class SessionStore(
  private val project: Project
) {
  private val lock = Any()
  private var snapshot = SessionSnapshot.EMPTY
  private var nextTurnId = 0

  val current: SessionSnapshot
    get() = synchronized(lock) { snapshot }

  fun update(change: (SessionSnapshot) -> SessionSnapshot) {
    val next =
      synchronized(lock) {
        snapshot = change(snapshot)
        snapshot
      }
    ApplicationManager.getApplication().invokeLater({
      project.messageBus.syncPublisher(SessionListener.TOPIC).changed(next)
    }, project.disposed)
  }

  fun addTurn(
    role: Role,
    text: String,
    walkthrough: Walkthrough? = null
  ): ChatTurn {
    val turn = synchronized(lock) { ChatTurn(TurnId(nextTurnId++), role, text, walkthrough) }
    update { it.copy(turns = it.turns + turn, chatId = it.chatId ?: ChatId.create()) }
    return turn
  }

  /** Shows an earlier chat: its turns, at the first step of its last walkthrough. */
  fun load(
    id: ChatId,
    turns: List<ChatTurn>
  ) {
    synchronized(lock) { nextTurnId = (turns.maxOfOrNull { it.id.value } ?: -1) + 1 }
    val last = turns.lastOrNull { it.walkthrough != null }
    val cursor = last?.let { StepCursor(it.id, 0) }
    update {
      it.copy(turns = turns, cursor = cursor, isBusy = false, progress = null, streamingText = "", chatId = id)
    }
  }

  fun clearTurns() {
    synchronized(lock) { nextTurnId = 0 }
    update {
      it.copy(turns = emptyList(), cursor = null, progress = null, streamingText = "", chatId = null)
    }
  }
}
