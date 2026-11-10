package dev.avi.walkthrough.ui

import com.intellij.openapi.editor.colors.EditorColors
import com.intellij.openapi.editor.colors.EditorColorsManager
import com.intellij.ui.JBColor
import com.intellij.util.ui.JBUI
import com.intellij.util.ui.UIUtil
import java.awt.Color

internal data class ThemeView(
  val vars: Map<String, String>,
  val isDark: Boolean
)

/** The IDE's current colors and fonts as the CSS custom properties `common.css` reads. */
internal object IdeTheme {
  private const val UI_FALLBACK = "system-ui, sans-serif"
  private const val CODE_FALLBACK = "\"JetBrains Mono\", Consolas, monospace"

  private val accent = JBColor.namedColor("Button.default.startBackground", JBColor(0x3574F0, 0x3574F0))
  private val accentForeground = JBColor.namedColor("Button.default.foreground", JBColor(0xFFFFFF, 0xFFFFFF))
  private val error = JBColor.namedColor("Label.errorForeground", JBColor(0xE55765, 0xE55765))

  fun of(surface: ThemeSurface): ThemeView {
    val scheme = EditorColorsManager.getInstance().globalScheme
    val editorBackground = scheme.defaultBackground
    val background = background(surface)
    val isEditor = surface == ThemeSurface.EDITOR
    val foreground =
      if (isEditor) {
        scheme.defaultForeground
      } else {
        UIUtil.getLabelForeground()
      }
    val documentationBackground = scheme.getColor(EditorColors.DOCUMENTATION_COLOR)
    val cardBackground =
      if (isEditor) {
        documentationBackground ?: editorBackground
      } else {
        editorBackground
      }
    val uiFont = UIUtil.getLabelFont()
    val colors =
      mapOf(
        "--ide-bg" to background,
        "--ide-fg" to foreground,
        "--ide-muted" to UIUtil.getContextHelpForeground(),
        "--ide-border" to JBColor.border(),
        "--ide-accent" to accent,
        "--ide-accent-fg" to accentForeground,
        "--ide-link" to JBUI.CurrentTheme.Link.Foreground.ENABLED,
        "--ide-input-bg" to UIUtil.getTextFieldBackground(),
        "--ide-hover-bg" to JBUI.CurrentTheme.ActionButton.hoverBackground(),
        "--ide-selected-bg" to
          JBUI.CurrentTheme.List.Selection
            .background(false),
        "--ide-code-bg" to cardBackground,
        "--ide-code-fg" to scheme.defaultForeground,
        "--ide-error" to error
      ).mapValues { (_, color: Color) -> Css.color(color) }
    val fonts =
      mapOf(
        "--ide-font-ui" to Css.fontFamily(uiFont.family, UI_FALLBACK),
        "--ide-font-size-ui" to Css.pixels(uiFont.size),
        "--ide-font-code" to Css.fontFamily(scheme.editorFontName, CODE_FALLBACK),
        "--ide-font-size-code" to Css.pixels(scheme.editorFontSize)
      )
    return ThemeView(vars = colors + fonts, isDark = !JBColor.isBright())
  }

  fun background(surface: ThemeSurface): Color =
    if (surface == ThemeSurface.EDITOR) {
      EditorColorsManager.getInstance().globalScheme.defaultBackground
    } else {
      UIUtil.getPanelBackground()
    }
}
