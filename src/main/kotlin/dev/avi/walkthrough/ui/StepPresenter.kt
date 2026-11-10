package dev.avi.walkthrough.ui

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.EditorFactoryEvent
import com.intellij.openapi.editor.event.EditorFactoryListener
import com.intellij.openapi.editor.ex.EditorEx
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.WalkthroughSession
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.tts.NarrationService
import dev.avi.walkthrough.voice.VoiceSession

/**
 * Shows the walkthrough's current step in the editor: opens the file at the step, highlights its lines and embeds
 * the explanation under them. Moves along with the cursor and cleans up when the chat resets or the editor closes.
 */
@Service(Service.Level.PROJECT)
internal class StepPresenter(
  private val project: Project
) : Disposable {
  private val session = WalkthroughSession.get(project)
  private var shown: Shown? = null
  private var lastView: StepView? = null

  /** The step whose editor the user closed; it stays closed until the walkthrough moves on. */
  private var dismissed: StepKey? = null

  private class Shown(
    val key: StepKey,
    val embed: StepEmbed
  )

  init {
    ViewChanges.subscribe(project = project, parent = this, onChange = ::refresh)
    EditorFactory.getInstance().addEditorFactoryListener(
      object : EditorFactoryListener {
        override fun editorReleased(event: EditorFactoryEvent) {
          val isShownEditor = shown?.embed?.editor === event.editor
          if (isShownEditor) {
            dismissed = shown?.key
            clear()
          }
        }
      },
      this
    )
  }

  private fun refresh() = present(session.current)

  private fun present(snapshot: SessionSnapshot) {
    val cursor = snapshot.cursor
    val step = snapshot.currentStep
    if (cursor == null || step == null) {
      clear()
      return
    }
    val key = StepKey(cursor = cursor, step = step)
    if (key == dismissed) {
      return
    }
    dismissed = null
    val current = shown
    val embed =
      if (current?.key == key) {
        current.embed
      } else {
        show(key)
      }
    embed ?: return
    val view = viewOf(key = key, snapshot = snapshot)
    if (view != lastView) {
      lastView = view
      embed.send(OutgoingType.STEP, view)
    }
  }

  private fun viewOf(
    key: StepKey,
    snapshot: SessionSnapshot
  ): StepView {
    val settings = Settings.get()
    // One voice at a time: while a Gemini Live conversation runs, Gemini explains the steps and the narration waits
    // for the play button
    val isVoiceActive =
      VoiceSession
        .get(project)
        .current.state.isActive
    val narration =
      NarrationOptions(
        isEnabled = settings.isNarrationEnabled,
        isAutoPlay = settings.isNarrationAutoPlay && !isVoiceActive
      )
    return StepViews.from(
      key = key,
      count = snapshot.stepCount,
      routing = ReplyTargetState.get(project).routing(snapshot),
      narration = narration
    )
  }

  private fun show(key: StepKey): StepEmbed? {
    clear()
    val file = findFile(key.step.file)
    if (file == null) {
      Notifier.warn(project, "Walkthrough step file not found: ${key.step.file.value}")
      return null
    }
    val descriptor = OpenFileDescriptor(project, file, key.step.lines.start - 1, 0)
    val focusEditor = false
    val editor =
      FileEditorManager
        .getInstance(project)
        .openTextEditor(descriptor, focusEditor) as? EditorEx ?: return null
    val lines =
      DocumentLines.clamp(
        start = key.step.lines.start,
        end = key.step.lines.end,
        lineCount = editor.document.lineCount
      ) ?: return null
    val embed = StepEmbed(parent = this, editor = editor, lines = lines) { message -> handle(key, message) }
    shown = Shown(key = key, embed = embed)
    embed.scrollIntoView()
    return embed
  }

  private fun clear() {
    shown?.let { Disposer.dispose(it.embed) }
    shown = null
    lastView = null
  }

  private fun findFile(path: ProjectPath): VirtualFile? {
    val root = project.guessProjectDir() ?: return null
    return root.findFileByRelativePath(path.value)
      ?: LocalFileSystem.getInstance().findFileByNioFile(root.toNioPath().resolve(path.value))
  }

  private fun handle(
    key: StepKey,
    message: PageMessage
  ) {
    val isCurrent = shown?.key == key
    if (!isCurrent) {
      return
    }
    if (PageActions.handleShared(project = project, message = message)) {
      return
    }
    when (message) {
      is PageMessage.Height -> shown?.embed?.resize(message.pixels)
      is PageMessage.StepReply -> reply(key = key, text = message.text)
      PageMessage.Narrate -> narrate(key)
      else -> Unit
    }
  }

  private fun reply(
    key: StepKey,
    text: String
  ) {
    val target = ReplyTargetState.get(project).routing(session.current).effective
    session.reply(text = text, target = target, step = key.step)
  }

  /** Synthesizes the step's narration off the UI thread and hands the clip to the page, if the step is still shown. */
  private fun narrate(key: StepKey) {
    NarrationService
      .get()
      .narrate(StepViews.narrationText(key.step))
      .thenApplyAsync(
        { outcome -> StepViews.narrationMessage(key = key, outcome = outcome) },
        AppExecutorUtil.getAppExecutorService()
      ).thenAccept { (type, data) ->
        ApplicationManager.getApplication().invokeLater({
          val isCurrent = shown?.key == key
          if (isCurrent) {
            shown?.embed?.send(type, data)
          }
        }, project.disposed)
      }
  }

  override fun dispose() {
    shown = null
  }

  companion object {
    fun get(project: Project) = project.service<StepPresenter>()
  }
}
