package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class TextToolAgentTest {
  private val walkthrough =
    "It starts in main.\n\n```walkthrough\n" +
      """{"title":"How","summary":"s","steps":[{"file":"a.kt","startLine":1,"endLine":1,"title":"t",""" +
      """"explanation":"e","narration":"n"}]}""" + "\n```"

  private fun run(
    replies: List<ChatReply>,
    session: SessionId? = null,
    isCancelled: () -> Boolean = { false }
  ): Pair<List<AgentEvent>, List<String>> {
    val prompts = mutableListOf<String>()
    val remaining = ArrayDeque(replies)
    val transport =
      ChatTransport { prompt ->
        prompts += prompt
        remaining.removeFirst()
      }
    val agent =
      TextToolAgent(
        serviceName = "Chat",
        transport = transport,
        tools = { call -> ToolResult(call, "Reading a.kt", "1| fun main() {}") },
        isCancelled = isCancelled,
        maxRounds = 3
      )
    val events = mutableListOf<AgentEvent>()
    agent.run(task = "task", session = session) { events += it }
    return events to prompts
  }

  @Test
  fun `explores with tools, then finishes with the walkthrough and the conversation id`() {
    val id = SessionId("conversation")
    val (events, prompts) =
      run(
        listOf(
          ChatReply.Answered("Looking.\n```tools\n[{\"tool\":\"read\",\"path\":\"a.kt\"}]\n```", id),
          ChatReply.Answered(walkthrough, SessionId("another"))
        )
      )
    assertEquals(
      listOf(
        AgentEvent.Progress("Asking Chat (message 1 of 3)"),
        AgentEvent.SessionStarted(id),
        AgentEvent.TextDelta("Looking."),
        AgentEvent.Progress("Reading a.kt"),
        AgentEvent.Progress("Asking Chat (message 2 of 3)"),
        AgentEvent.Finished(walkthrough, id)
      ),
      events
    )
    assertTrue("1| fun main() {}" in prompts[1])
    assertNotNull(WalkthroughParser.parse((events.last() as AgentEvent.Finished).text).walkthrough)
  }

  @Test
  fun `a resumed conversation keeps its id`() {
    val resumed = SessionId("earlier")
    val (events, _) = run(listOf(ChatReply.Answered("Short answer.", SessionId("new"))), session = resumed)
    assertEquals(AgentEvent.SessionStarted(resumed), events.first())
    assertEquals(AgentEvent.Finished("Short answer.", resumed), events.last())
  }

  @Test
  fun `a failed message fails the run once`() {
    val (events, _) = run(listOf(ChatReply.Failed("allowance spent")))
    val expected = listOf(AgentEvent.Progress("Asking Chat (message 1 of 3)"), AgentEvent.Failed("allowance spent"))
    assertEquals(expected, events)
  }

  @Test
  fun `asking for files on the last message fails`() {
    val tools = ChatReply.Answered("```tools\n[{\"tool\":\"list\"}]\n```", null)
    val (events, _) = run(listOf(tools, tools, tools))
    assertEquals(AgentEvent.Failed("Chat still asked for files after 3 messages"), events.last())
    assertEquals(1, events.count { it is AgentEvent.Failed || it is AgentEvent.Finished })
  }

  @Test
  fun `a cancelled run ends as cancelled without asking`() {
    val (events, prompts) = run(emptyList(), isCancelled = { true })
    assertEquals(listOf(AgentEvent.Failed(RunTranscript.CANCELLED)), events)
    assertTrue(prompts.isEmpty())
  }
}
