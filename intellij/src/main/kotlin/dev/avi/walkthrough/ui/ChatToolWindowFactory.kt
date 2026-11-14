package dev.avi.walkthrough.ui

import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.openapi.wm.ToolWindowManager
import com.intellij.ui.content.ContentFactory

/** Adds the chat tool window. */
class ChatToolWindowFactory :
  ToolWindowFactory,
  DumbAware {
  override fun createToolWindowContent(
    project: Project,
    toolWindow: ToolWindow
  ) {
    val panel = ChatPanel(project)
    val content = ContentFactory.getInstance().createContent(panel.component, null, false)
    content.putUserData(ChatPanel.KEY, panel)
    content.setDisposer(panel)
    content.preferredFocusableComponent = panel.component
    toolWindow.contentManager.addContent(content)
  }
}

internal object ChatToolWindow {
  /** The id `plugin.xml` gives the tool window. */
  private const val ID = "Code Walkthrough"

  /** Shows and activates the tool window, then hands its chat panel to [then]. */
  fun open(
    project: Project,
    then: (ChatPanel) -> Unit
  ) {
    val toolWindow = ToolWindowManager.getInstance(project).getToolWindow(ID) ?: return
    toolWindow.activate({
      toolWindow.contentManager.contents
        .firstNotNullOfOrNull { it.getUserData(ChatPanel.KEY) }
        ?.let(then)
    }, true)
  }
}
