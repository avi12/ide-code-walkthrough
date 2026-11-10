package dev.avi.walkthrough.voice.glic

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.application.runReadActionBlocking
import com.intellij.openapi.editor.LogicalPosition
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.TextRange
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.ui.DocumentLines
import dev.avi.walkthrough.ui.ProjectFiles
import dev.avi.walkthrough.ui.StepEmbed
import dev.avi.walkthrough.ui.StepPresenter
import java.awt.Graphics2D
import java.awt.image.BufferedImage
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ExecutionException
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import javax.swing.JComponent

/** The step on screen as Gemini gets it: its code as text, and a picture of the editor around it. */
internal object StepPictures {
  private const val CONTEXT_LINES = 4
  private const val SCALE = 1.5
  private const val MAX_SOURCE_WIDTH = 1100
  private const val MAX_SOURCE_HEIGHT = 900
  private const val PAINT_TIMEOUT_SECONDS = 2L

  /** The step's lines with their numbers, read from the document (unsaved edits included). Any thread. */
  fun code(
    project: Project,
    step: WalkthroughStep?
  ): List<CodeLine>? {
    step ?: return null
    return runReadActionBlocking { readCode(project = project, step = step) }
  }

  private fun readCode(
    project: Project,
    step: WalkthroughStep
  ): List<CodeLine>? {
    val file = ProjectFiles.find(project = project, path = step.file) ?: return null
    val document = FileDocumentManager.getInstance().getDocument(file) ?: return null
    val lines =
      DocumentLines.clamp(start = step.lines.start, end = step.lines.end, lineCount = document.lineCount)
        ?: return null
    return lines.map { line ->
      val range = TextRange(document.getLineStartOffset(line), document.getLineEndOffset(line))
      CodeLine(number = line + 1, text = document.getText(range))
    }
  }

  /**
   * A JPEG of the step's editor, painted from the JVM (no screen capture), or of its code drawn plainly when that
   * editor is not on screen. Call it off the EDT: it waits for the EDT to paint.
   */
  fun picture(
    project: Project,
    step: WalkthroughStep?,
    code: List<CodeLine>?
  ): Picture? {
    val painted = onEdt { paintStepEditor(project) }
    val image = painted ?: step?.let { code?.let { lines -> CodeImage.render(lines, it.lines.start..it.lines.end) } }
    return image?.let(CodeImage::jpeg)
  }

  private fun onEdt(paint: () -> BufferedImage?): BufferedImage? {
    val future = CompletableFuture<BufferedImage?>()
    ApplicationManager.getApplication().invokeLater({ future.complete(paint()) }, ModalityState.any())
    return try {
      future.get(PAINT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
    } catch (_: TimeoutException) {
      null
    } catch (_: ExecutionException) {
      null
    }
  }

  private fun paintStepEditor(project: Project): BufferedImage? {
    if (project.isDisposed) {
      return null
    }
    val embed = StepPresenter.get(project).stepOnScreen ?: return null
    val isOnScreen = embed.editor.component.isShowing
    return if (isOnScreen) {
      paint(embed)
    } else {
      null
    }
  }

  private fun paint(embed: StepEmbed): BufferedImage? {
    val editor = embed.editor
    val lastLine = editor.document.lineCount - 1
    val first = (embed.lines.first - CONTEXT_LINES).coerceAtLeast(0)
    val last = (embed.lines.last + CONTEXT_LINES).coerceIn(first, lastLine.coerceAtLeast(first))
    val top = editor.logicalPositionToXY(LogicalPosition(first, 0)).y
    val bottom = editor.logicalPositionToXY(LogicalPosition(last, 0)).y + editor.lineHeight
    val gutter = editor.gutterComponentEx
    val content = editor.contentComponent
    val width = (gutter.width + content.width).coerceAtMost(MAX_SOURCE_WIDTH)
    val height = (bottom - top).coerceAtMost(MAX_SOURCE_HEIGHT)
    val isEmpty = width <= 0 || height <= 0
    if (isEmpty) {
      return null
    }
    val image = BufferedImage((width * SCALE).toInt(), (height * SCALE).toInt(), BufferedImage.TYPE_INT_RGB)
    val graphics = image.createGraphics()
    graphics.scale(SCALE, SCALE)
    graphics.color = editor.colorsScheme.defaultBackground
    graphics.fillRect(0, 0, width, height)
    paintPart(graphics = graphics, component = gutter, left = 0, top = top, height = height)
    paintPart(graphics = graphics, component = content, left = gutter.width, top = top, height = height)
    graphics.dispose()
    return image
  }

  private fun paintPart(
    graphics: Graphics2D,
    component: JComponent,
    left: Int,
    top: Int,
    height: Int
  ) {
    val part = graphics.create() as Graphics2D
    part.translate(left, -top)
    part.clipRect(0, top, component.width, height)
    component.paint(part)
    part.dispose()
  }
}
