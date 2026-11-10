package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

internal class RunTranscriptTest {
  private fun run(
    signals: List<StreamSignal>,
    end: ProcessEnd = ProcessEnd.Exited(code = 0, stderrTail = "")
  ): List<AgentEvent> {
    val transcript = RunTranscript()
    return signals.flatMap { transcript.accept(it) } + transcript.end(end)
  }

  @Test
  fun `session is announced once per id`() {
    val id = SessionId("a")
    val events = run(listOf(StreamSignal.Session(id), StreamSignal.Session(id), StreamSignal.TextBlock("x")))
    assertEquals(listOf(AgentEvent.SessionStarted(id), AgentEvent.TextDelta("x"), AgentEvent.Finished("x", id)), events)
  }

  @Test
  fun `exactly one terminal event, the first one wins`() {
    val events =
      run(
        listOf(StreamSignal.TextBlock("x"), StreamSignal.Result(null), StreamSignal.Failure("late")),
        ProcessEnd.Exited(code = 1, stderrTail = "boom")
      )
    assertEquals(listOf(AgentEvent.TextDelta("x"), AgentEvent.Finished("x", null)), events)
  }

  @Test
  fun `deltas join into one message, a block end starts the next with a break`() {
    val events =
      run(
        listOf(
          StreamSignal.TextDelta("Let me "),
          StreamSignal.TextDelta("look."),
          StreamSignal.BlockEnd,
          StreamSignal.TextDelta("Answer")
        )
      )
    assertEquals(
      listOf(
        AgentEvent.TextDelta("Let me "),
        AgentEvent.TextDelta("look."),
        AgentEvent.TextDelta("\n\n"),
        AgentEvent.TextDelta("Answer"),
        AgentEvent.Finished("Answer", null)
      ),
      events
    )
  }

  @Test
  fun `reported result text wins over the streamed text`() {
    val events = run(listOf(StreamSignal.TextBlock("streamed"), StreamSignal.Result("reported")))
    assertEquals(AgentEvent.Finished("reported", null), events.last())
  }

  @Test
  fun `the whole text is the answer when only an earlier message holds the block`() {
    val block = "```walkthrough\n{}\n```"
    val events = run(listOf(StreamSignal.TextBlock(block), StreamSignal.TextBlock("Done.")))
    assertEquals(AgentEvent.Finished("$block\n\nDone.", null), events.last())
  }

  @Test
  fun `failed exit explains with the last warning, then stderr, then the code`() {
    val warned = run(listOf(StreamSignal.Warning("rate limited")), ProcessEnd.Exited(code = 2, stderrTail = "trace"))
    assertEquals(AgentEvent.Failed("rate limited"), warned.last())
    val stderr = run(emptyList(), ProcessEnd.Exited(code = 2, stderrTail = "  not logged in \n"))
    assertEquals(AgentEvent.Failed("not logged in"), stderr.last())
    val bare = run(emptyList(), ProcessEnd.Exited(code = 3, stderrTail = ""))
    assertEquals(AgentEvent.Failed("The agent exited with code 3"), bare.last())
  }

  @Test
  fun `success with no text fails, cancel and launch failure fail`() {
    assertEquals(listOf(AgentEvent.Failed("The agent returned no answer")), run(emptyList()))
    assertEquals(listOf(AgentEvent.Failed(RunTranscript.CANCELLED)), run(emptyList(), ProcessEnd.Cancelled))
    assertEquals(listOf(AgentEvent.Failed("no exe")), run(emptyList(), ProcessEnd.LaunchFailed("no exe")))
  }
}
