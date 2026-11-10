package dev.avi.walkthrough.ui

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.SystemInfo
import dev.avi.walkthrough.MicMode
import dev.avi.walkthrough.Settings
import java.awt.AWTException
import java.awt.Robot
import java.awt.event.KeyEvent

/** The mic button: Windows voice typing (Win+H) dictates into whatever field has focus. */
internal object MicInput {
  /** Long enough for the page's prompt to take focus before the voice typing bar opens. */
  private const val FOCUS_SETTLE_MILLISECONDS = 150

  val isAvailable
    get() = Settings.get().micMode == MicMode.WINDOWS_VOICE_TYPING && SystemInfo.isWindows

  /** The mic button toggles a Gemini Live voice conversation instead of dictating. */
  val isGeminiLive
    get() = Settings.get().micMode == MicMode.GEMINI_LIVE

  /** Focuses [page] (whose script has already focused its prompt), then presses Win+H off the UI thread. */
  fun dictate(
    project: Project,
    page: WebPage
  ) {
    if (!isAvailable) {
      return
    }
    page.focus()
    ApplicationManager.getApplication().executeOnPooledThread {
      val failure = pressVoiceTypingShortcut()
      failure?.let { Notifier.warn(project, "Could not start Windows voice typing: $it") }
    }
  }

  /** Null when the keys were pressed, otherwise why not. */
  private fun pressVoiceTypingShortcut(): String? =
    try {
      val robot = Robot()
      robot.delay(FOCUS_SETTLE_MILLISECONDS)
      robot.keyPress(KeyEvent.VK_WINDOWS)
      robot.keyPress(KeyEvent.VK_H)
      robot.keyRelease(KeyEvent.VK_H)
      robot.keyRelease(KeyEvent.VK_WINDOWS)
      null
    } catch (error: AWTException) {
      error.message ?: "the system does not allow simulated keys"
    } catch (error: SecurityException) {
      error.message ?: "simulated keys are not permitted"
    }
}
