package dev.avi.walkthrough.voice.glic

import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.voice.VoiceBrief
import java.security.MessageDigest

internal enum class BlockKind(
  val id: String
) {
  HEADING("heading"),
  PARAGRAPH("paragraph")
}

/** One block of the shared tab's page content: a heading or a paragraph of text. */
internal data class ViewBlock(
  val kind: BlockKind,
  val text: String
)

private fun heading(text: String) = ViewBlock(kind = BlockKind.HEADING, text = text)

private fun paragraph(text: String) = ViewBlock(kind = BlockKind.PARAGRAPH, text = text)

/** One numbered source line of the step on screen. */
internal data class CodeLine(
  val number: Int,
  val text: String
)

/**
 * The IDE as Gemini reads it: the text the extension hands Gemini as the shared tab's "annotated page content".
 * [id] changes whenever any of it does, which makes the extension share the tab again so Gemini pulls it.
 */
internal data class GlicView(
  val id: String,
  val title: String,
  val blocks: List<ViewBlock>
)

/** Builds [GlicView] from the session and the code of the step on screen. Pure. */
internal object GlicViews {
  const val BASE_TITLE = "Code Walkthrough"
  private const val STEP_SUMMARY_CHARS = 400
  private const val MAX_CODE_LINES = 80
  private const val ID_HEX_CHARS = 16

  fun title(snapshot: SessionSnapshot) = walkthroughOnScreen(snapshot)?.let { "$BASE_TITLE: ${it.title}" } ?: BASE_TITLE

  fun of(
    snapshot: SessionSnapshot,
    code: List<CodeLine>?
  ): GlicView {
    val walkthrough = walkthroughOnScreen(snapshot)
    val blocks =
      buildList {
        add(heading("$BASE_TITLE, in the user's IDE"))
        if (walkthrough == null) {
          add(paragraph("No walkthrough is on screen yet."))
        } else {
          addAll(walkthroughBlocks(walkthrough = walkthrough, snapshot = snapshot, code = code))
        }
        addAll(latestAnswer(snapshot))
        if (snapshot.isBusy) {
          add(paragraph("The coding agent is still working on the user's latest request."))
        }
      }
    val title = title(snapshot)
    return GlicView(id = idOf(title = title, blocks = blocks), title = title, blocks = blocks)
  }

  private fun walkthroughOnScreen(snapshot: SessionSnapshot): Walkthrough? {
    val cursor = snapshot.cursor ?: return null
    return snapshot.turns.firstOrNull { it.id == cursor.turn }?.walkthrough
  }

  private fun walkthroughBlocks(
    walkthrough: Walkthrough,
    snapshot: SessionSnapshot,
    code: List<CodeLine>?
  ): List<ViewBlock> {
    val step = snapshot.currentStep
    val index = snapshot.cursor?.stepIndex ?: 0
    val count = walkthrough.steps.size
    return buildList {
      add(heading("Walkthrough: ${walkthrough.title}"))
      add(paragraph("$count steps. ${VoiceBrief.capped(walkthrough.summary)}"))
      if (step != null) {
        add(heading("On screen: step ${index + 1} of $count, ${step.title}"))
        add(paragraph("In ${step.file.value}, ${lineSpan(step.lines)}."))
        code?.takeIf { it.isNotEmpty() }?.let { add(paragraph("Code, each line after its number:\n${numbered(it)}")) }
        add(paragraph("Explanation: ${VoiceBrief.capped(step.explanation)}"))
        add(paragraph("Spoken version: ${VoiceBrief.capped(step.narration)}"))
      }
      add(heading("Every step"))
      walkthrough.steps.forEachIndexed {
        stepIndex,
        each
        ->
        add(paragraph(stepSummary(index = stepIndex, step = each)))
      }
    }
  }

  /** The newest agent answer when it came without a walkthrough, e.g. a reply to a follow-up. */
  private fun latestAnswer(snapshot: SessionSnapshot): List<ViewBlock> {
    val answer = snapshot.turns.lastOrNull { it.role == Role.AGENT } ?: return emptyList()
    val isPlainAnswer = answer.walkthrough == null && answer.id != snapshot.cursor?.turn
    if (!isPlainAnswer) {
      return emptyList()
    }
    return listOf(heading("The coding agent's latest answer"), paragraph(VoiceBrief.capped(answer.text)))
  }

  private fun stepSummary(
    index: Int,
    step: WalkthroughStep
  ) = "Step ${index + 1}: ${step.title}, in ${step.file.value}, ${lineSpan(step.lines)}. " +
    VoiceBrief.capped(text = step.explanation, limit = STEP_SUMMARY_CHARS)

  private fun lineSpan(lines: LineRange): String {
    val isOneLine = lines.start == lines.end
    return if (isOneLine) {
      "line ${lines.start}"
    } else {
      "lines ${lines.start} to ${lines.end}"
    }
  }

  private fun numbered(code: List<CodeLine>): String {
    val shown = code.take(MAX_CODE_LINES)
    val width = shown.maxOf { it.number.toString().length }
    val lines = shown.map { "${it.number.toString().padStart(width)}  ${it.text}" }
    val isCut = code.size > shown.size
    return if (isCut) {
      (lines + "(${code.size - shown.size} more lines)").joinToString("\n")
    } else {
      lines.joinToString("\n")
    }
  }

  private fun idOf(
    title: String,
    blocks: List<ViewBlock>
  ): String {
    val digest = MessageDigest.getInstance("SHA-256")
    digest.update(title.toByteArray(Charsets.UTF_8))
    blocks.forEach { block ->
      digest.update(0)
      digest.update(block.kind.id.toByteArray(Charsets.UTF_8))
      digest.update(0)
      digest.update(block.text.toByteArray(Charsets.UTF_8))
    }
    return digest.digest().joinToString("") { "%02x".format(it) }.take(ID_HEX_CHARS)
  }
}
