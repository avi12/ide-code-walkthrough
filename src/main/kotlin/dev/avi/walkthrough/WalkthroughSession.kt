package dev.avi.walkthrough

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import dev.avi.walkthrough.agent.WalkthroughPrompt
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.pade.PadeBridgeClient
import dev.avi.walkthrough.pade.PadeLink
import dev.avi.walkthrough.pade.PadeLinkDetector
import dev.avi.walkthrough.pade.PadeReplyOutcome
import dev.avi.walkthrough.recents.RecentChats

/** One project's walkthrough chat: the entry point the UI calls. State lives in [SessionStore], runs in [AgentConversation]. */
@Service(Service.Level.PROJECT)
internal class WalkthroughSession(
  project: Project
) : Disposable {
  private val projectRoot = project.guessProjectDir()?.toNioPath()
  private val store = SessionStore(project)
  private val conversation =
    AgentConversation(store, projectRoot) { snapshot, sessionId ->
      RecentChats.get(project).record(snapshot, sessionId)
    }

  /** Opens chats kept from earlier. */
  val history = ChatHistory(project, store, conversation)

  init {
    ApplicationManager.getApplication().executeOnPooledThread { refresh() }
  }

  val current: SessionSnapshot
    get() = store.current

  /** Looks again for the PADE session (it may open this project after the IDE started) and the agent. Blocking. */
  fun refresh(): PadeLink? {
    val link = projectRoot?.let { PadeLinkDetector.detect(it) }
    store.update { it.copy(padeLink = link) }
    conversation.refreshAgent()
    return link
  }

  fun ask(question: String) {
    val text = question.trim()
    if (text.isEmpty()) {
      return
    }
    store.addTurn(Role.USER, text)
    conversation.send(WalkthroughPrompt.question(text), ConversationTarget.Own)
  }

  /** A reply to the walkthrough, optionally about one step (from the explanation shown in the editor). */
  fun reply(
    text: String,
    target: ReplyTarget,
    step: WalkthroughStep?
  ) {
    val trimmed = text.trim()
    if (trimmed.isEmpty()) {
      return
    }
    store.addTurn(Role.USER, trimmed)
    val prompt = WalkthroughPrompt.followUp(trimmed, step)
    val isPadeTarget = target == ReplyTarget.PADE && Settings.get().isPadeReplyEnabled
    if (!isPadeTarget) {
      conversation.send(prompt, ConversationTarget.Own)
      return
    }
    ApplicationManager.getApplication().executeOnPooledThread {
      when (val link = refresh()) {
        is PadeLink.Bridge -> sendToPade(link, prompt)
        is PadeLink.Resume -> conversation.send(prompt, ConversationTarget.Pade(link.conversationId, link.agent))
        null -> store.addTurn(Role.AGENT, "No PADE session found for this project; reply to the chat instead")
      }
    }
  }

  fun cancel() = conversation.cancel()

  fun next() = store.update { it.movedBy(1) }

  fun previous() = store.update { it.movedBy(-1) }

  fun goTo(cursor: StepCursor) = store.update { it.at(cursor) }

  /** Forgets the conversation; the next question starts a new agent session. */
  fun reset() {
    conversation.forget()
    store.clearTurns()
    store.update { it.copy(isBusy = false) }
  }

  /** Blocking; runs on a pooled thread. */
  private fun sendToPade(
    link: PadeLink.Bridge,
    prompt: String
  ) {
    store.update { it.copy(isBusy = true, progress = "Sending to PADE") }
    val note =
      when (val outcome = PadeBridgeClient.send(link, prompt)) {
        PadeReplyOutcome.Delivered -> "Sent to the PADE session; the answer continues there"
        PadeReplyOutcome.SessionGone -> "The PADE session is gone; reply again to continue here"
        is PadeReplyOutcome.Failed -> "Could not reach PADE: ${outcome.message}"
      }
    store.update { it.copy(isBusy = false, progress = null) }
    store.addTurn(Role.AGENT, note)
  }

  override fun dispose() = conversation.cancel()

  companion object {
    fun get(project: Project) = project.service<WalkthroughSession>()
  }
}
