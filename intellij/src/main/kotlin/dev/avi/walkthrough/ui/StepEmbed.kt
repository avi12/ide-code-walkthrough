package dev.avi.walkthrough.ui

import com.intellij.openapi.Disposable
import com.intellij.openapi.editor.Inlay
import com.intellij.openapi.editor.LogicalPosition
import com.intellij.openapi.editor.ScrollType
import com.intellij.openapi.editor.ex.EditorEx
import com.intellij.openapi.editor.impl.EditorEmbeddedComponentManager
import com.intellij.openapi.editor.markup.HighlighterLayer
import com.intellij.openapi.editor.markup.HighlighterTargetArea
import com.intellij.openapi.editor.markup.LineMarkerRenderer
import com.intellij.openapi.editor.markup.RangeHighlighter
import com.intellij.openapi.editor.markup.TextAttributes
import com.intellij.openapi.util.Disposer
import com.intellij.ui.ColorUtil
import com.intellij.ui.jcef.JBCefApp
import com.intellij.util.ui.JBUI
import dev.avi.walkthrough.model.LineRange
import java.awt.BorderLayout
import java.awt.Color
import java.awt.Dimension
import java.awt.Font
import java.awt.event.MouseAdapter
import java.awt.event.MouseEvent
import javax.swing.JComponent
import javax.swing.JPanel

/**
 * One step on screen in an editor: its lines highlighted with a gutter bar, and the explanation page embedded as a
 * full-width block below the last line. The block is as tall as the page reports its content to be.
 */
internal class StepEmbed(
  parent: Disposable,
  val editor: EditorEx,
  val lines: IntRange,
  onMessage: (PageMessage) -> Unit
) : Disposable {
  private val page: WebPage
  private val holder: ContentHolder
  private var focusHighlighter: RangeHighlighter? = null

  init {
    Disposer.register(parent, this)
    highlight(lines)
    page = WebPage(this, WebPageKind.STEP) { message -> onPageMessage(message, onMessage) }
    holder = ContentHolder(page.component)
    forwardPageCursor()
  }

  private val inlay = embed()

  init {
    inlay?.let { Disposer.register(this, it) }
  }

  private fun embed(): Inlay<*>? {
    val isRelatedToPrecedingText = true
    val isShownAbove = false
    val isShownWhenFolded = true
    val isFullWidth = true
    val properties =
      EditorEmbeddedComponentManager.Properties(
        EditorEmbeddedComponentManager.ResizePolicy.none(),
        null,
        isRelatedToPrecedingText,
        isShownAbove,
        isShownWhenFolded,
        isFullWidth,
        INLAY_PRIORITY,
        editor.document.getLineEndOffset(lines.last)
      )
    return EditorEmbeddedComponentManager.getInstance().addComponent(editor, holder, properties)
  }

  /**
   * The editor sets its own text cursor over everything inside it, hiding the one the page asks for (a hand over a
   * button), so the cursor the page reports is handed to the editor as a custom one while the pointer is over the page.
   */
  private fun forwardPageCursor() {
    val component = page.component
    component.addMouseListener(
      object : MouseAdapter() {
        override fun mouseExited(event: MouseEvent) {
          editor.setCustomCursor(this@StepEmbed, null)
        }
      }
    )
  }

  private fun onPageMessage(
    message: PageMessage,
    onMessage: (PageMessage) -> Unit
  ) {
    if (message is PageMessage.SetCursor) {
      editor.setCustomCursor(this, PageCursors.of(message.css))
    } else {
      onMessage(message)
    }
  }

  /** Lights up the lines the voice is on (a stronger shade inside the step's own), or clears it for null. */
  fun focusLines(range: LineRange?) {
    focusHighlighter?.dispose()
    focusHighlighter = null
    val document = editor.document
    val clamped =
      range?.let { DocumentLines.clamp(start = it.start, end = it.end, lineCount = document.lineCount) } ?: return
    val accent = JBUI.CurrentTheme.Focus.focusColor()
    val background = ColorUtil.mix(editor.colorsScheme.defaultBackground, accent, FOCUS_STRENGTH)
    focusHighlighter =
      editor.markupModel.addRangeHighlighter(
        document.getLineStartOffset(clamped.first),
        document.getLineEndOffset(clamped.last),
        HighlighterLayer.SELECTION,
        TextAttributes(null, background, null, null, Font.PLAIN),
        HighlighterTargetArea.LINES_IN_RANGE
      )
    editor.scrollingModel.scrollTo(LogicalPosition(clamped.first, 0), ScrollType.MAKE_VISIBLE)
  }

  /** Puts the step's first lines near the top, leaving room below for the explanation. */
  fun scrollIntoView() {
    val topLine = (lines.first - CONTEXT_LINES_ABOVE).coerceAtLeast(0)
    val top = editor.logicalPositionToXY(LogicalPosition(topLine, 0)).y
    editor.scrollingModel.scrollVertically(top)
  }

  fun send(
    type: OutgoingType,
    data: Any
  ) = page.send(type = type, data = data)

  /** Sizes the block to the page's content height, given in CSS pixels. */
  fun resize(cssPixels: Int) {
    val height = JBCefApp.normalizeScaledSize(cssPixels).coerceAtLeast(MINIMUM_HEIGHT)
    if (height == holder.contentHeight) {
      return
    }
    holder.contentHeight = height
    holder.revalidate()
    inlay?.update()
  }

  private fun highlight(lines: IntRange) {
    val document = editor.document
    val scheme = editor.colorsScheme
    val accent = JBUI.CurrentTheme.Focus.focusColor()
    val background = ColorUtil.mix(scheme.defaultBackground, accent, HIGHLIGHT_STRENGTH)
    val attributes = TextAttributes(null, background, null, null, Font.PLAIN)
    val highlighter: RangeHighlighter =
      editor.markupModel.addRangeHighlighter(
        document.getLineStartOffset(lines.first),
        document.getLineEndOffset(lines.last),
        HighlighterLayer.SELECTION - 1,
        attributes,
        HighlighterTargetArea.LINES_IN_RANGE
      )
    highlighter.lineMarkerRenderer = gutterBar(accent)
    highlighter.setErrorStripeMarkColor(accent)
    highlighter.isThinErrorStripeMark = true
    Disposer.register(this) { highlighter.dispose() }
  }

  private fun gutterBar(color: Color) =
    LineMarkerRenderer { _, graphics, bounds ->
      graphics.color = color
      graphics.fillRect(bounds.x, bounds.y, JBUI.scale(GUTTER_BAR_WIDTH), bounds.height)
    }

  override fun dispose() {
    focusHighlighter?.dispose()
    if (!editor.isDisposed) {
      editor.setCustomCursor(this, null)
    }
  }

  /** Wraps the page so the block's height comes from the page's content, not from Swing. */
  private class ContentHolder(
    content: JComponent
  ) : JPanel(BorderLayout()) {
    var contentHeight = INITIAL_HEIGHT

    init {
      isOpaque = false
      add(content, BorderLayout.CENTER)
    }

    override fun getPreferredSize() = Dimension(super.getPreferredSize().width, contentHeight)
  }

  private companion object {
    const val HIGHLIGHT_STRENGTH = 0.14
    const val FOCUS_STRENGTH = 0.34
    const val GUTTER_BAR_WIDTH = 3
    const val MINIMUM_HEIGHT = 40
    const val INLAY_PRIORITY = 0
    const val CONTEXT_LINES_ABOVE = 2
    val INITIAL_HEIGHT = JBUI.scale(160)
  }
}
