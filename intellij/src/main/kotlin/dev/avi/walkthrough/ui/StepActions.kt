package dev.avi.walkthrough.ui

import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.project.DumbAwareAction
import dev.avi.walkthrough.WalkthroughSession

/** Moves the walkthrough one step; enabled only while there is a step to move to. */
open class StepMoveAction internal constructor(
  private val delta: Int
) : DumbAwareAction() {
  override fun getActionUpdateThread() = ActionUpdateThread.BGT

  override fun update(event: AnActionEvent) {
    val project = event.project
    val snapshot = project?.let { WalkthroughSession.get(it).current }
    val cursor = snapshot?.cursor
    val target = cursor?.let { it.stepIndex + delta }
    val canMove = snapshot != null && target != null && target in 0 until snapshot.stepCount
    event.presentation.isEnabled = canMove
    event.presentation.isVisible = project != null
  }

  override fun actionPerformed(event: AnActionEvent) {
    val project = event.project ?: return
    val session = WalkthroughSession.get(project)
    if (delta > 0) {
      session.next()
    } else {
      session.previous()
    }
  }
}

/** Goes to the next step. */
class NextStepAction : StepMoveAction(1)

/** Goes to the previous step. */
class PreviousStepAction : StepMoveAction(-1)
