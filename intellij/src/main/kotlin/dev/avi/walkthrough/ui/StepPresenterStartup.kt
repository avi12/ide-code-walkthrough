package dev.avi.walkthrough.ui

import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity

/** Starts the step presenter with the project, so it hears every session change. */
class StepPresenterStartup : ProjectActivity {
  override suspend fun execute(project: Project) {
    StepPresenter.get(project)
  }
}
