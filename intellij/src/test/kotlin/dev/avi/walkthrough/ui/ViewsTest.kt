package dev.avi.walkthrough.ui

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import dev.avi.walkthrough.ReplyTarget
import dev.avi.walkthrough.SessionSnapshot
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.ChatTurn
import dev.avi.walkthrough.model.LineRange
import dev.avi.walkthrough.model.ProjectPath
import dev.avi.walkthrough.model.Role
import dev.avi.walkthrough.model.SessionId
import dev.avi.walkthrough.model.StepCursor
import dev.avi.walkthrough.model.TurnId
import dev.avi.walkthrough.model.Walkthrough
import dev.avi.walkthrough.model.WalkthroughStep
import dev.avi.walkthrough.pade.PadeLink
import dev.avi.walkthrough.voice.Captions
import dev.avi.walkthrough.voice.Speaker
import dev.avi.walkthrough.voice.VoiceState
import dev.avi.walkthrough.voice.VoiceStatus
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ViewsTest {
  private val step =
    WalkthroughStep(
      file = ProjectPath("src/App.kt"),
      lines = LineRange(10, 24),
      title = "Entry point",
      explanation = "Starts **here**",
      mermaid = " ",
      narration = "It starts here."
    )
  private val walkthrough = Walkthrough(title = "Startup", summary = "How it boots", steps = listOf(step, step))
  private val snapshot =
    SessionSnapshot(
      turns =
        listOf(
          ChatTurn(TurnId(0), Role.USER, "How does startup work?", null),
          ChatTurn(TurnId(1), Role.AGENT, "Here is the walk", walkthrough)
        ),
      cursor = StepCursor(TurnId(1), 1),
      isBusy = false,
      progress = null,
      streamingText = "",
      agent = AgentKind.CLAUDE,
      offeredAgents = listOf(AgentKind.CLAUDE),
      padeLink = null
    )

  /** What the page actually receives: the JSON inside the `WalkthroughHost.receive(...)` call. */
  private fun pageData(
    type: OutgoingType,
    data: Any
  ): JsonObject {
    val script = PageScript.receive(type = type, data = data)
    val json = script.removePrefix("WalkthroughHost.receive(").removeSuffix(");")
    val message = JsonParser.parseString(json).asJsonObject
    assertEquals(type.id, message["type"].asString)
    return message["data"].asJsonObject
  }

  @Test
  fun `chat state carries turns, cursor and step locations as the page reads them`() {
    val routing = ReplyRouting(chosen = ReplyTarget.CHAT, canReplyToPade = false)
    val data = pageData(OutgoingType.STATE, ChatViews.from(snapshot, routing, isMicEnabled = true))
    val agentTurn = data["turns"].asJsonArray[1].asJsonObject
    assertEquals(1, agentTurn["id"].asInt)
    assertEquals("AGENT", agentTurn["role"].asString)
    val firstStep =
      agentTurn["walkthrough"]
        .asJsonObject["steps"]
        .asJsonArray[0]
        .asJsonObject
    assertEquals("src/App.kt:10-24", firstStep["location"].asString)
    val cursor = data["cursor"].asJsonObject
    assertEquals(1, cursor["turn"].asInt)
    assertEquals(1, cursor["stepIndex"].asInt)
    assertEquals(2, data["stepCount"].asInt)
    assertEquals("Entry point", data["currentStepTitle"].asString)
    assertEquals("CHAT", data["replyTarget"].asString)
    assertTrue(data["isMicEnabled"].asBoolean)
    assertFalse(data.has("progress"))
  }

  @Test
  fun `chat state carries the voice conversation and its captions as the page reads them`() {
    val routing = ReplyRouting(chosen = ReplyTarget.CHAT, canReplyToPade = false)
    val captions = Captions.append(captions = emptyList(), speaker = Speaker.USER, text = "next step")
    val status = VoiceStatus(state = VoiceState.LISTENING, captions = captions, error = null)
    val voice = VoiceView.of(status = status, isLive = true)
    val data = pageData(OutgoingType.STATE, ChatViews.from(snapshot, routing, isMicEnabled = true, voice = voice))
    val view = data["voice"].asJsonObject
    assertTrue(view["isLive"].asBoolean)
    assertEquals("LISTENING", view["state"].asString)
    assertFalse(view.has("error"))
    val caption = view["captions"].asJsonArray[0].asJsonObject
    assertEquals("USER", caption["speaker"].asString)
    assertEquals("next step", caption["text"].asString)
    assertTrue(caption["isOpen"].asBoolean)
  }

  @Test
  fun `PADE is the reply target only when chosen, linked and enabled`() {
    val linked = snapshot.copy(padeLink = PadeLink.Resume(SessionId("s"), AgentKind.CLAUDE))
    assertEquals(ReplyTarget.PADE, ReplyRouting.of(linked, ReplyTarget.PADE, isPadeReplyEnabled = true).effective)
    assertEquals(ReplyTarget.CHAT, ReplyRouting.of(linked, ReplyTarget.PADE, isPadeReplyEnabled = false).effective)
    assertEquals(ReplyTarget.CHAT, ReplyRouting.of(snapshot, ReplyTarget.PADE, isPadeReplyEnabled = true).effective)
    assertEquals(ReplyTarget.CHAT, ReplyRouting.of(linked, ReplyTarget.CHAT, isPadeReplyEnabled = true).effective)
  }

  @Test
  fun `step view drops a blank diagram and numbers the step`() {
    val key = StepKey(StepCursor(TurnId(1), 1), step)
    val view =
      StepViews.from(
        key = key,
        count = 2,
        routing = ReplyRouting(chosen = ReplyTarget.PADE, canReplyToPade = true),
        narration = NarrationOptions(isEnabled = true, isAutoPlay = false)
      )
    val data = pageData(OutgoingType.STEP, view)
    assertFalse(data.has("mermaid"))
    assertEquals(1, data["index"].asInt)
    assertEquals("PADE", data["replyTarget"].asString)
    assertEquals(key.id, data["key"].asString)
  }

  @Test
  fun `step location names one line without a range`() {
    assertEquals("a.kt:7", StepLocation.format(ProjectPath("a.kt"), LineRange(7, 7)))
  }
}
