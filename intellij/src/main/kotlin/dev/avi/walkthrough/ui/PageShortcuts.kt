package dev.avi.walkthrough.ui

import com.intellij.openapi.actionSystem.ActionManager
import com.intellij.openapi.actionSystem.ActionPlaces
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.keymap.KeymapManager
import org.cef.browser.CefBrowser
import org.cef.handler.CefKeyboardHandler.CefKeyEvent
import org.cef.handler.CefKeyboardHandlerAdapter
import org.cef.misc.BoolRef
import java.awt.Component
import java.awt.event.InputEvent
import javax.swing.KeyStroke

/**
 * The embedded browser takes every keystroke before the IDE sees it, so a chord like Ctrl+Alt+S (Settings) did
 * nothing while focus was in a page. A chord with both Ctrl and Alt that the active keymap binds to an action runs
 * that action; everything else (typing, copy and paste, an AltGr letter with no binding) stays in the page.
 */
internal class PageShortcuts(
  private val owner: Component
) : CefKeyboardHandlerAdapter() {
  override fun onPreKeyEvent(
    browser: CefBrowser,
    event: CefKeyEvent,
    isKeyboardShortcut: BoolRef
  ): Boolean {
    val isKeyDown = event.type == CefKeyEvent.EventType.KEYEVENT_RAWKEYDOWN
    val hasCtrlAndAlt = event.modifiers and CTRL_AND_ALT == CTRL_AND_ALT
    if (!isKeyDown || !hasCtrlAndAlt) {
      return false
    }
    val keyStroke = KeyStroke.getKeyStroke(event.windows_key_code, awtModifiers(event.modifiers))
    val keymap = KeymapManager.getInstance().activeKeymap
    val actionId = keymap.getActionIds(keyStroke).firstOrNull() ?: return false
    ApplicationManager.getApplication().invokeLater {
      val action = ActionManager.getInstance().getAction(actionId) ?: return@invokeLater
      ActionManager.getInstance().tryToExecute(action, null, owner, ActionPlaces.UNKNOWN, true)
    }
    return true
  }

  private fun awtModifiers(cef: Int): Int {
    var awt = 0
    if (cef and SHIFT != 0) {
      awt = awt or InputEvent.SHIFT_DOWN_MASK
    }
    if (cef and CTRL != 0) {
      awt = awt or InputEvent.CTRL_DOWN_MASK
    }
    if (cef and ALT != 0) {
      awt = awt or InputEvent.ALT_DOWN_MASK
    }
    return awt
  }

  private companion object {
    const val SHIFT = 2
    const val CTRL = 4
    const val ALT = 8
    const val CTRL_AND_ALT = CTRL or ALT
  }
}
