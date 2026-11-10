package dev.avi.walkthrough.voice.glic

import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.voice.Caption
import dev.avi.walkthrough.voice.Captions
import dev.avi.walkthrough.voice.LiveLanguage
import dev.avi.walkthrough.voice.Speaker
import dev.avi.walkthrough.voice.VoiceCommand
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNotEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import javax.imageio.ImageIO

internal class CueParserTest {
  @Test
  fun `reads every cue the brief teaches`() {
    assertEquals(
      listOf(VoiceCommand.WalkThrough("How does login work?")),
      CueParser.parse("Starting a walkthrough: How does login work? It takes a minute or two.")
    )
    assertEquals(listOf(VoiceCommand.NextStep), CueParser.parse("Showing the next step. Here we parse the token."))
    assertEquals(listOf(VoiceCommand.PreviousStep), CueParser.parse("Sure. Showing the previous step."))
    assertEquals(listOf(VoiceCommand.GoToStep(2)), CueParser.parse("Showing step 3. This one routes."))
    assertEquals(
      listOf(VoiceCommand.Reply(text = "Why is the cache keyed by user?", isToPade = false)),
      CueParser.parse("Asking the coding agent: Why is the cache keyed by user?")
    )
    assertEquals(
      listOf(VoiceCommand.Reply(text = "rename the helper", isToPade = true)),
      CueParser.parse("Sending to PADE: rename the helper.")
    )
    assertEquals(listOf(VoiceCommand.Stop), CueParser.parse("Okay. Stopping the walkthrough."))
    assertEquals(listOf(VoiceCommand.EndVoiceSession), CueParser.parse("Goodbye! Ending the voice session."))
  }

  @Test
  fun `forgives case, spacing and how captions spell walkthrough`() {
    assertEquals(
      listOf(VoiceCommand.WalkThrough("how the cache works")),
      CueParser.parse("starting a  walk-through on how the cache works.")
    )
    assertEquals(
      listOf(VoiceCommand.WalkThrough("auth")),
      CueParser.parse("STARTING A WALK THROUGH: auth")
    )
  }

  @Test
  fun `reads a step number said as a word and refuses step zero`() {
    assertEquals(listOf(VoiceCommand.GoToStep(3)), CueParser.parse("Showing step four."))
    assertEquals(listOf(VoiceCommand.GoToStep(11)), CueParser.parse("Showing step number 12"))
    assertEquals(emptyList<VoiceCommand>(), CueParser.parse("Showing step zero."))
    assertEquals(emptyList<VoiceCommand>(), CueParser.parse("Showing step."))
  }

  @Test
  fun `finds several cues in the order they were said`() {
    assertEquals(
      listOf(VoiceCommand.Stop, VoiceCommand.WalkThrough("How is the database opened?")),
      CueParser.parse("Stopping the walkthrough. Starting a walkthrough: How is the database opened?")
    )
  }

  @Test
  fun `stays quiet for ordinary speech and for a cue without its question`() {
    assertEquals(emptyList<VoiceCommand>(), CueParser.parse("In the next step we show the router."))
    assertEquals(emptyList<VoiceCommand>(), CueParser.parse("Let me know when you want to start a walkthrough."))
    assertEquals(emptyList<VoiceCommand>(), CueParser.parse("Starting a walkthrough:"))
  }

  @Test
  fun `a cue inside Hebrew speech still counts`() {
    assertEquals(listOf(VoiceCommand.NextStep), CueParser.parse("בסדר. Showing the next step. כאן אנחנו"))
  }
}

internal class GlicBriefTest {
  @Test
  fun `teaches every cue word for word, then asks for Ready`() {
    LiveLanguage.entries.forEach { language ->
      val brief = GlicBrief.brief(language)
      VoiceCue.entries.forEach { assertTrue("\"${it.phrase}\"" in brief, it.phrase) }
      assertTrue(language.rule in brief)
      assertTrue(brief.endsWith("Reply to this message with only the word Ready."))
    }
  }

  @Test
  fun `the cue the brief gives as an example is one the parser reads`() {
    val example = Regex("as in \"([^\"]+)\"").find(GlicBrief.brief(LiveLanguage.ENGLISH))?.groupValues?.get(1)
    assertEquals(listOf(VoiceCommand.GoToStep(2)), CueParser.parse(example.orEmpty()))
  }

  @Test
  fun `has a spoken nudge for every event in every language`() {
    LiveLanguage.entries.forEach { language ->
      ClipEvent.entries.forEach { assertTrue(GlicBrief.nudge(it, language).isNotBlank()) }
    }
  }
}

internal class GlicViewTest {
  private val first =
    WalkthroughStep(
      file = ProjectPath("src/App.kt"),
      lines = LineRange(10, 11),
      title = "Entry point",
      explanation = "Starts here",
      mermaid = null,
      narration = "It starts here."
    )
  private val second = first.copy(title = "Router", lines = LineRange(30, 30), explanation = "Routes the call")
  private val walkthrough = Walkthrough(title = "Startup", summary = "How it boots", steps = listOf(first, second))
  private val question = ChatTurn(TurnId(0), Role.USER, "How does startup work?", null)
  private val answer = ChatTurn(TurnId(1), Role.AGENT, "Here is the walk", walkthrough)
  private val answered =
    SessionSnapshot.EMPTY.copy(turns = listOf(question, answer), cursor = StepCursor(TurnId(1), 0))
  private val code = listOf(CodeLine(10, "fun main() {"), CodeLine(11, "  start()"))

  private fun texts(view: GlicView) = view.blocks.map { it.text }

  @Test
  fun `says when nothing is on screen yet`() {
    val view = GlicViews.of(snapshot = SessionSnapshot.EMPTY, code = null)
    assertEquals(GlicViews.BASE_TITLE, view.title)
    assertTrue("No walkthrough is on screen yet." in texts(view))
  }

  @Test
  fun `shows the step on screen with its numbered code, explanation and narration, then every step`() {
    val view = GlicViews.of(snapshot = answered, code = code)
    assertEquals("Code Walkthrough: Startup", view.title)
    val text = texts(view)
    assertTrue("On screen: step 1 of 2, Entry point" in text, text.toString())
    assertTrue("In src/App.kt, lines 10 to 11." in text, text.toString())
    assertTrue("Code, each line after its number:\n10  fun main() {\n11    start()" in text, text.toString())
    assertTrue("Explanation: Starts here" in text)
    assertTrue("Spoken version: It starts here." in text)
    assertTrue("Step 2: Router, in src/App.kt, line 30. Routes the call" in text, text.toString())
    assertEquals(BlockKind.HEADING, view.blocks.first { it.text.startsWith("On screen") }.kind)
  }

  @Test
  fun `the id changes with what is shown and only then`() {
    val onFirst = GlicViews.of(snapshot = answered, code = code)
    assertEquals(onFirst.id, GlicViews.of(snapshot = answered.copy(progress = "Reading files"), code = code).id)
    assertNotEquals(onFirst.id, GlicViews.of(snapshot = answered.movedBy(1), code = null).id)
    assertNotEquals(onFirst.id, GlicViews.of(snapshot = answered, code = code + CodeLine(12, "}")).id)
    assertNotEquals(onFirst.id, GlicViews.of(snapshot = answered.copy(isBusy = true), code = code).id)
  }

  @Test
  fun `carries an answer that came without a walkthrough`() {
    val followUp = ChatTurn(TurnId(2), Role.USER, "Why?", null)
    val reply = ChatTurn(TurnId(3), Role.AGENT, "Because the cache is per user.", null)
    val view = GlicViews.of(snapshot = answered.copy(turns = answered.turns + followUp + reply), code = code)
    assertTrue("The coding agent's latest answer" in texts(view))
    assertTrue("Because the cache is per user." in texts(view))
    assertFalse("The coding agent's latest answer" in texts(GlicViews.of(snapshot = answered, code = code)))
  }
}

internal class ScrapedCaptionsTest {
  private fun report(
    line: String,
    text: String,
    isFinal: Boolean = false,
    speaker: Speaker = Speaker.GEMINI
  ) = BridgeReport.Caption(line = CaptionLineId(line), speaker = speaker, text = text, isFinal = isFinal)

  @Test
  fun `a growing line replaces itself and closes when final`() {
    val growing = ScrapedCaptions.apply(emptyList(), report("p-0", "Showing"))
    val final = ScrapedCaptions.apply(growing, report("p-0", "Showing the next step.", isFinal = true))
    assertEquals(
      listOf(Caption(speaker = Speaker.GEMINI, text = "Showing the next step.", isOpen = false)),
      final.map { it.caption }
    )
  }

  @Test
  fun `new lines are added and only the latest stay`() {
    val many =
      (0 until 20).fold(
        emptyList<LineCaption>()
      ) { lines, index -> ScrapedCaptions.apply(lines, report("p-$index", "line $index")) }
    assertEquals(Captions.MAX_CAPTIONS, many.size)
    assertEquals("line 19", many.last().caption.text)
  }
}

internal class CodeImageTest {
  @Test
  fun `draws the code and encodes it as a JPEG of the same size`() {
    val image = CodeImage.render(listOf(CodeLine(9, "val x = 1"), CodeLine(10, "\treturn x")), highlighted = 10..10)
    assertNotNull(image)
    val picture = CodeImage.jpeg(checkNotNull(image))
    assertNotNull(picture)
    val decoded = ImageIO.read(checkNotNull(picture).jpeg.inputStream())
    assertEquals(picture.width, decoded.width)
    assertEquals(picture.height, decoded.height)
    assertNull(CodeImage.render(emptyList(), highlighted = 1..1))
  }
}
