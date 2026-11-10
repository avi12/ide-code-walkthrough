package dev.avi.walkthrough.ui

import com.intellij.openapi.project.Project
import com.intellij.openapi.project.guessProjectDir
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import dev.avi.walkthrough.model.ProjectPath

/** A walkthrough step's file in the project. */
internal object ProjectFiles {
  fun find(
    project: Project,
    path: ProjectPath
  ): VirtualFile? {
    val root = project.guessProjectDir() ?: return null
    return root.findFileByRelativePath(path.value)
      ?: LocalFileSystem.getInstance().findFileByNioFile(root.toNioPath().resolve(path.value))
  }
}
