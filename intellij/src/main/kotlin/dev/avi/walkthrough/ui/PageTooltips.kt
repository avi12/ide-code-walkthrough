package dev.avi.walkthrough.ui

import com.intellij.ide.IdeTooltip
import com.intellij.ide.IdeTooltipManager
import com.intellij.openapi.ui.popup.Balloon
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import java.awt.Point
import java.awt.Rectangle
import javax.swing.JComponent

/**
 * The IDE's own tooltip for a page's `title`. The embedded browser draws no tooltip and a native one would not
 * reach the IDE's tooltip manager, so the page reports which element is hovered and the IDE shows it under it.
 */
internal object PageTooltips {
  private const val SIDE_PADDING = 8
  private const val VERTICAL_PADDING = 4

  /** Shows [text] under [anchor] (CSS pixels of the page, which are the component's own units); blank hides it. */
  fun show(
    owner: JComponent,
    text: String,
    anchor: Rectangle
  ) {
    val manager = IdeTooltipManager.getInstance()
    if (text.isBlank()) {
      manager.hideCurrent(null)
      return
    }
    val label =
      JBLabel(text).apply { border = JBUI.Borders.empty(VERTICAL_PADDING, SIDE_PADDING) }
    val below = Point(anchor.x + anchor.width / 2, anchor.y + anchor.height)
    val tooltip = IdeTooltip(owner, below, label).setPreferredPosition(Balloon.Position.below)
    manager.show(tooltip, true)
  }
}
