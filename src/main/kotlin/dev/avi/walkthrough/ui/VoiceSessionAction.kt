package dev.avi.walkthrough.ui

import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.project.DumbAwareAction
import dev.avi.walkthrough.voice.VoiceSession

/** Starts a hands-free Gemini Live conversation (or ends the running one) and shows the chat with its captions. */
class VoiceSessionAction : DumbAwareAction() {
  override fun getActionUpdateThread() = ActionUpdateThread.BGT

  override fun update(event: AnActionEvent) {
    val project = event.project
    event.presentation.isEnabledAndVisible = project != null
    val isActive =
      project?.let {
        VoiceSession
          .get(it)
          .current.state.isActive
      } == true
    event.presentation.text =
      if (isActive) {
        "Stop Voice Session"
      } else {
        "Start Voice Session"
      }
  }

  override fun actionPerformed(event: AnActionEvent) {
    val project = event.project ?: return
    VoiceSession.get(project).toggle()
    ChatToolWindow.open(project) { }
  }
}
