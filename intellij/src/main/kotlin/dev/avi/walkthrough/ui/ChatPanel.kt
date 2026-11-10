package dev.avi.walkthrough.ui

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Key
import com.intellij.ui.components.JBLabel
import com.intellij.ui.jcef.JBCefApp
import com.intellij.util.ui.JBUI
import dev.avi.walkthrough.AgentChoice
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.WalkthroughSession
import dev.avi.walkthrough.recents.RecentChats
import dev.avi.walkthrough.voice.VoiceSession
import javax.swing.JComponent
import javax.swing.SwingConstants

/** The chat tool window's content: the chat page, or a note when this IDE has no JCEF. */
internal class ChatPanel(
  private val project: Project
) : Disposable {
  private val session = WalkthroughSession.get(project)
  private val page =
    if (JBCefApp.isSupported()) {
      WebPage(this, WebPageKind.CHAT, ::handle)
    } else {
      null
    }
  private var isPushScheduled = false

  val component: JComponent = page?.component ?: unsupportedNote()

  init {
    ViewChanges.subscribe(project = project, parent = this, onChange = ::schedulePush)
    push()
  }

  /** Focuses the prompt, replacing its text with [prefill] when given. */
  fun focusPrompt(prefill: String?) {
    val page = page ?: return
    page.focus()
    page.send(OutgoingType.FOCUS_PROMPT, FocusPromptView(prefill))
  }

  // Streaming sends many snapshots in a burst; render only the latest one
  private fun schedulePush() {
    if (isPushScheduled) {
      return
    }
    isPushScheduled = true
    ApplicationManager.getApplication().invokeLater({
      isPushScheduled = false
      push()
    }, project.disposed)
  }

  private fun push() {
    val page = page ?: return
    val snapshot = session.current
    val routing = ReplyTargetState.get(project).routing(snapshot)
    val isLive = MicInput.isGeminiLive
    val voice = VoiceView.of(status = VoiceSession.get(project).current, isLive = isLive)
    val isMicEnabled = MicInput.isAvailable || isLive
    page.send(
      OutgoingType.STATE,
      ChatViews.from(
        snapshot = snapshot,
        routing = routing,
        isMicEnabled = isMicEnabled,
        voice = voice,
        choices =
          ChatChoices(
            model =
              ModelView.of(
                offered = snapshot.offeredAgents,
                choice = Settings.get().agent,
                resolved = snapshot.agent,
                modelOf = Settings.get()::model
              ),
            effort = snapshot.agent?.let { EffortView.of(it, Settings.get().effort(it)) },
            recents = RecentChats.get(project).summaries.map(RecentView::of)
          )
      )
    )
  }

  private fun handle(message: PageMessage) {
    if (PageActions.handleShared(project = project, message = message)) {
      return
    }
    when (message) {
      is PageMessage.Ask -> ask(message.text)
      PageMessage.Mic -> mic()
      is PageMessage.SetModel -> chooseModel(message)
      is PageMessage.SetEffort -> chooseEffort(message)
      is PageMessage.OpenRecent -> session.history.open(message.id)
      is PageMessage.DeleteRecent -> RecentChats.get(project).remove(message.id).also { push() }
      PageMessage.ClearRecents -> RecentChats.get(project).clear().also { push() }
      else -> Unit
    }
  }

  /** The agent and model are the user's settings, kept per agent; they apply from the next prompt. */
  private fun chooseModel(message: PageMessage.SetModel) {
    val settings = Settings.get()
    settings.agent = message.agent
    val kind = (message.agent as? AgentChoice.Fixed)?.kind
    if (kind != null) {
      settings.setModel(kind, message.model)
    }
    ApplicationManager.getApplication().executeOnPooledThread { session.refresh() }
  }

  private fun chooseEffort(message: PageMessage.SetEffort) {
    val kind = session.current.agent ?: return
    Settings.get().setEffort(kind, message.effort)
    push()
  }

  /** The mic button: a Gemini Live conversation when that is the mic mode, otherwise Windows voice typing. */
  private fun mic() {
    if (MicInput.isGeminiLive) {
      VoiceSession.get(project).toggle()
      return
    }
    page?.let { MicInput.dictate(project = project, page = it) }
  }

  private fun ask(text: String) {
    val routing = ReplyTargetState.get(project).routing(session.current)
    if (routing.effective == ReplyTarget.PADE) {
      session.reply(text = text, target = ReplyTarget.PADE, step = null)
    } else {
      session.ask(text)
    }
  }

  private fun unsupportedNote() =
    JBLabel(
      "<html><center>Code Walkthrough needs the IDE's built-in browser (JCEF), which is not available here.<br>" +
        "Choose a boot runtime with JCEF (Help | Find Action | Choose Boot Java Runtime) and restart.</center></html>",
      SwingConstants.CENTER
    ).apply { border = JBUI.Borders.empty(UNSUPPORTED_PADDING) }

  override fun dispose() = Unit

  companion object {
    private const val UNSUPPORTED_PADDING = 16

    val KEY = Key.create<ChatPanel>("dev.avi.walkthrough.ChatPanel")
  }
}
