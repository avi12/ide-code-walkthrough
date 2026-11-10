package dev.avi.walkthrough.ui

import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.project.Project

internal object Notifier {
  private const val GROUP_ID = "Code Walkthrough"

  fun warn(
    project: Project,
    message: String
  ) {
    NotificationGroupManager
      .getInstance()
      .getNotificationGroup(GROUP_ID)
      .createNotification(message, NotificationType.WARNING)
      .notify(project)
  }
}
