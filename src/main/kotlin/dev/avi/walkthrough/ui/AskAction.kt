package dev.avi.walkthrough.ui

import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import com.intellij.openapi.vfs.VfsUtilCore
import dev.avi.walkthrough.model.ProjectPath

/** Opens the chat and focuses its prompt; with code selected, the prompt starts as a question about it. */
class AskAction : DumbAwareAction() {
  override fun getActionUpdateThread() = ActionUpdateThread.BGT

  override fun update(event: AnActionEvent) {
    event.presentation.isEnabledAndVisible = event.project != null
  }

  override fun actionPerformed(event: AnActionEvent) {
    val project = event.project ?: return
    val prefill = selectionQuestion(project = project, event = event)
    ChatToolWindow.open(project) { panel -> panel.focusPrompt(prefill) }
  }

  private fun selectionQuestion(
    project: Project,
    event: AnActionEvent
  ): String? {
    val editor = event.getData(CommonDataKeys.EDITOR) ?: return null
    val file = event.getData(CommonDataKeys.VIRTUAL_FILE) ?: return null
    val selection = editor.selectionModel
    if (!selection.hasSelection()) {
      return null
    }
    val document = editor.document
    val endLine = document.getLineNumber(selection.selectionEnd)
    val lines =
      AskPrefill.selectedLines(
        startLine = document.getLineNumber(selection.selectionStart),
        endLine = endLine,
        isEndAtLineStart = selection.selectionEnd == document.getLineStartOffset(endLine)
      )
    val root = project.guessProjectDir()
    val path = root?.let { VfsUtilCore.getRelativePath(file, it) } ?: file.path
    return AskPrefill.forSelection(file = ProjectPath(path), lines = lines)
  }
}
