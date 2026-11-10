package dev.avi.walkthrough.ui

import com.intellij.ide.BrowserUtil
import com.intellij.openapi.project.Project
import dev.avi.walkthrough.WalkthroughSession

/** The page messages the chat and the step explanation handle the same way. */
internal object PageActions {
  /** Handles [message] if it is a shared one; false leaves it to the page's own host. */
  fun handleShared(
    project: Project,
    message: PageMessage
  ): Boolean {
    val session = WalkthroughSession.get(project)
    when (message) {
      is PageMessage.SetTarget -> ReplyTargetState.get(project).chosen = message.target
      is PageMessage.OpenLink -> BrowserUtil.browse(message.url)
      is PageMessage.GoTo -> session.goTo(message.cursor)
      PageMessage.Next -> session.next()
      PageMessage.Previous -> session.previous()
      PageMessage.Cancel -> session.cancel()
      PageMessage.Reset -> session.reset()
      else -> return false
    }
    return true
  }
}
