package dev.avi.walkthrough.voice

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class CaptionsTest {
  private fun say(
    captions: List<Caption>,
    speaker: Speaker,
    parts: List<String>
  ) = parts.fold(captions) { result, text -> Captions.append(captions = result, speaker = speaker, text = text) }

  @Test
  fun `joins the fragments of one speaker into one line`() {
    val captions = say(captions = emptyList(), speaker = Speaker.GEMINI, parts = listOf(" Hello", " there"))
    assertEquals(listOf(Caption(speaker = Speaker.GEMINI, text = "Hello there", isOpen = true)), captions)
  }

  @Test
  fun `starts a new line when the other one speaks`() {
    val gemini = say(captions = emptyList(), speaker = Speaker.GEMINI, parts = listOf("Hi"))
    val both = say(captions = gemini, speaker = Speaker.USER, parts = listOf("Hey"))
    assertEquals(listOf("Hi", "Hey"), both.map { it.text })
    assertFalse(both[0].isOpen)
  }

  @Test
  fun `starts a new line after the turn ends, and keeps only the latest lines`() {
    val captions =
      (0 until 20).fold(emptyList<Caption>()) { result, index ->
        Captions.close(Captions.append(captions = result, speaker = Speaker.GEMINI, text = "line $index"))
      }
    assertEquals(Captions.MAX_CAPTIONS, captions.size)
    assertEquals("line 19", captions.last().text)
  }
}

internal class VoiceToolsTest {
  private fun call(
    name: String,
    args: String = "{}"
  ) = FunctionCall(id = ToolCallId("c"), name = name, args = JsonParser.parseString(args).asJsonObject)

  private fun command(call: FunctionCall): VoiceCommand {
    val reading = VoiceTools.read(call)
    check(reading is ToolCallReading.Command) { "Expected a command, got $reading" }
    return reading.command
  }

  @Test
  fun `reads every tool into its command`() {
    assertEquals(
      VoiceCommand.WalkThrough("How does login work?"),
      command(call("walk_through", """{"question":" How does login work? "}"""))
    )
    assertEquals(VoiceCommand.NextStep, command(call("next_step")))
    assertEquals(VoiceCommand.PreviousStep, command(call("previous_step")))
    assertEquals(VoiceCommand.Stop, command(call("stop")))
    assertEquals(VoiceCommand.EndVoiceSession, command(call("end_voice_session")))
  }

  @Test
  fun `go to step counts from one for the user and from zero for the cursor`() {
    assertEquals(VoiceCommand.GoToStep(2), command(call("go_to_step", """{"step_number":3}""")))
    assertEquals(VoiceCommand.GoToStep(0), command(call("go_to_step", """{"step_number":1.0}""")))
    assertTrue(VoiceTools.read(call("go_to_step", """{"step_number":0}""")) is ToolCallReading.Invalid)
    assertTrue(VoiceTools.read(call("go_to_step", """{"step_number":2.5}""")) is ToolCallReading.Invalid)
    assertTrue(VoiceTools.read(call("go_to_step", """{"step_number":"two"}""")) is ToolCallReading.Invalid)
  }

  @Test
  fun `reply goes to PADE only when Gemini says so`() {
    assertEquals(
      VoiceCommand.Reply(text = "Why?", isToPade = false),
      command(call("reply", """{"text":"Why?"}"""))
    )
    assertEquals(
      VoiceCommand.Reply(text = "Why?", isToPade = true),
      command(call("reply", """{"text":"Why?","to_pade":true}"""))
    )
  }

  @Test
  fun `explains a call it cannot run`() {
    val unknown = VoiceTools.read(call("format_disk"))
    check(unknown is ToolCallReading.Invalid) { "Expected invalid, got $unknown" }
    assertTrue("format_disk" in unknown.reason)
    val missing = VoiceTools.read(call("walk_through", """{"question":"  "}"""))
    check(missing is ToolCallReading.Invalid) { "Expected invalid, got $missing" }
    assertTrue("question" in missing.reason)
  }

  @Test
  fun `declares one function per tool`() {
    assertEquals(
      VoiceTool.entries.size,
      VoiceTool.declarations
        .map { it.name }
        .toSet()
        .size
    )
    assertTrue(VoiceTool.entries.all { VoiceTool.byId(it.id) == it })
    assertTrue(VoiceTool.declarations.all { it.description.isNotBlank() })
  }

  @Test
  fun `tool args are JSON objects`() {
    assertEquals(JsonObject(), call("next_step").args)
  }
}

internal class VoiceBriefTest {
  private val first =
    WalkthroughStep(
      file = ProjectPath("src/App.kt"),
      lines = LineRange(10, 24),
      title = "Entry point",
      explanation = "Starts **here**",
      mermaid = null,
      narration = "It starts here."
    )
  private val second = first.copy(title = "Router", lines = LineRange(30, 30), narration = "Then it routes.")
  private val walkthrough = Walkthrough(title = "Startup", summary = "How it boots", steps = listOf(first, second))
  private val question = ChatTurn(TurnId(0), Role.USER, "How does startup work?", null)
  private val answer = ChatTurn(TurnId(1), Role.AGENT, "Here is the walk", walkthrough)
  private val asked = SessionSnapshot.EMPTY.copy(turns = listOf(question), isBusy = true)
  private val answered = asked.copy(turns = listOf(question, answer), cursor = StepCursor(TurnId(1), 0), isBusy = false)

  @Test
  fun `the instructions name the tools and the language`() {
    val instructions = VoiceBrief.instructions(LiveLanguage.HEBREW)
    VoiceTool.entries.forEach { assertTrue(it.id in instructions, it.id) }
    assertTrue(VoiceBrief.IDE_PREFIX in instructions)
    assertTrue(instructions.endsWith(LiveLanguage.HEBREW.rule))
  }

  @Test
  fun `the step context says where the step is and what it explains`() {
    val context = VoiceBrief.stepContext(answered.at(StepCursor(TurnId(1), 1)))
    assertEquals(
      "Walkthrough \"Startup\".\n" +
        "Step 2 of 2: \"Router\", in src/App.kt, line 30.\n" +
        "Explanation: Starts **here**\n" +
        "Spoken version: Then it routes.",
      context
    )
    assertNull(VoiceBrief.stepContext(asked))
  }

  @Test
  fun `a walkthrough that arrives is spoken, once`() {
    val tracker = BriefingTracker(SessionSnapshot.EMPTY)
    assertNull(tracker.observe(asked))
    val briefing = tracker.observe(answered)
    check(briefing is Briefing.Spoken) { "Expected a spoken briefing, got $briefing" }
    assertTrue(briefing.text.startsWith(VoiceBrief.IDE_PREFIX))
    assertTrue("\"Startup\", 2 steps" in briefing.text, briefing.text)
    assertTrue("Step 1 of 2" in briefing.text, briefing.text)
    assertNull(tracker.observe(answered.copy(progress = "idle")))
  }

  @Test
  fun `an answer without a walkthrough is spoken too`() {
    val tracker = BriefingTracker(asked)
    val note = ChatTurn(TurnId(1), Role.AGENT, "No agent CLI found", null)
    val briefing = tracker.observe(asked.copy(turns = listOf(question, note)))
    check(briefing is Briefing.Spoken) { "Expected a spoken briefing, got $briefing" }
    assertTrue("No agent CLI found" in briefing.text)
  }

  @Test
  fun `a step the user clicks to is quiet context, and a step a tool already reported is skipped`() {
    val tracker = BriefingTracker(answered)
    val clicked = answered.movedBy(1)
    val briefing = tracker.observe(clicked)
    check(briefing is Briefing.Quiet) { "Expected a quiet briefing, got $briefing" }
    assertTrue("Step 2 of 2" in briefing.text)

    val back = clicked.movedBy(-1)
    tracker.markBriefed(back.cursor)
    assertNull(tracker.observe(back))
  }

  @Test
  fun `a reset chat lets the same turn ids arrive again`() {
    val tracker = BriefingTracker(answered)
    assertNull(tracker.observe(SessionSnapshot.EMPTY))
    assertTrue(tracker.observe(answered) is Briefing.Spoken)
  }

  @Test
  fun `a step move answers with the new step, or says why it did not move`() {
    val moved = VoiceBrief.stepMoved(before = answered, after = answered.movedBy(1))
    assertTrue(moved.startsWith("Now on screen"), moved)
    assertTrue("Router" in moved)
    val stuck = VoiceBrief.stepMoved(before = answered, after = answered.movedBy(-1))
    assertTrue(stuck.startsWith("There is no such step"), stuck)
    assertTrue("No walkthrough" in VoiceBrief.stepMoved(before = asked, after = asked))
  }

  @Test
  fun `a reply says where it went`() {
    assertTrue("PADE session" in VoiceBrief.replySent(isToPade = true, wasPadeRequested = true))
    assertTrue("No PADE session" in VoiceBrief.replySent(isToPade = false, wasPadeRequested = true))
    assertTrue("coding agent" in VoiceBrief.replySent(isToPade = false, wasPadeRequested = false))
  }

  @Test
  fun `the voice states that are a running conversation`() {
    assertEquals(
      setOf(VoiceState.CONNECTING, VoiceState.LISTENING, VoiceState.SPEAKING),
      VoiceState.entries.filter { it.isActive }.toSet()
    )
  }
}
