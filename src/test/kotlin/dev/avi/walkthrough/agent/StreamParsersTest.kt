package dev.avi.walkthrough.agent

import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class ClaudeStreamParserTest {
  private val claudeSession = SessionId("119351bd-6871-4ac8-9a52-3ccd2857c39a")

  @Test
  fun `real stream gives session, tool progress, streamed text and the result`() {
    val events = Fixtures.replay(ClaudeStreamParser(Fixtures.activity()), Fixtures.lines("claude-stream.jsonl"))
    assertEquals(
      listOf(
        AgentEvent.SessionStarted(claudeSession),
        AgentEvent.Progress("Searching for println"),
        AgentEvent.TextDelta("hi there friend"),
        AgentEvent.Finished("hi there friend", claudeSession)
      ),
      events
    )
  }

  @Test
  fun `text blocks without partial messages are whole blocks`() {
    val parser = ClaudeStreamParser(Fixtures.activity())
    val line =
      """{"type":"assistant","message":{"content":[{"type":"text","text":"Hello"}]},""" +
        """"parent_tool_use_id":null}"""
    assertEquals(listOf(StreamSignal.TextBlock("Hello")), parser.parse(line))
  }

  @Test
  fun `read tool shows the project-relative path`() {
    val parser = ClaudeStreamParser(Fixtures.activity())
    val path = Fixtures.SMOKE_ROOT.replace("\\", "\\\\") + "\\\\src\\\\main.kt"
    val line =
      """{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read",""" +
        """"input":{"file_path":"$path"}}]}}"""
    assertEquals(listOf(StreamSignal.BlockEnd, StreamSignal.Progress("Reading src/main.kt")), parser.parse(line))
  }

  @Test
  fun `subagent lines are ignored`() {
    val parser = ClaudeStreamParser(Fixtures.activity())
    val line =
      """{"type":"assistant","message":{"content":[{"type":"text","text":"x"}]},""" +
        """"parent_tool_use_id":"toolu_1"}"""
    assertEquals(emptyList<StreamSignal>(), parser.parse(line))
  }

  @Test
  fun `error result fails the run`() {
    val parser = ClaudeStreamParser(Fixtures.activity())
    val line = """{"type":"result","subtype":"error_during_execution","is_error":true,"result":"","session_id":"s1"}"""
    val events = Fixtures.replay(parser, listOf(line))
    assertEquals(
      listOf(AgentEvent.SessionStarted(SessionId("s1")), AgentEvent.Failed("error_during_execution")),
      events
    )
  }

  @Test
  fun `non-json lines are skipped`() {
    val parser = ClaudeStreamParser(Fixtures.activity())
    assertEquals(emptyList<StreamSignal>(), parser.parse("Warning: something on stdout"))
    assertEquals(emptyList<StreamSignal>(), parser.parse("{broken"))
  }
}

internal class CodexStreamParserTest {
  private val thread = SessionId("01a1c4ae-630d-7c63-b261-5563ec0a398c")

  @Test
  fun `real exec run gives thread id, the shell command and the answer`() {
    val events = Fixtures.replay(CodexStreamParser(Fixtures.activity()), Fixtures.lines("codex-exec.jsonl"))
    assertEquals(
      listOf(
        AgentEvent.SessionStarted(thread),
        AgentEvent.Progress("Running Get-Content -LiteralPath 'main.kt'"),
        AgentEvent.TextDelta("hi"),
        AgentEvent.Finished("hi", thread)
      ),
      events
    )
  }

  @Test
  fun `real resume keeps the thread id`() {
    val events = Fixtures.replay(CodexStreamParser(Fixtures.activity()), Fixtures.lines("codex-resume.jsonl"))
    assertEquals(AgentEvent.Finished("again", thread), events.last())
  }

  @Test
  fun `only the last message is the answer`() {
    val lines =
      listOf(
        """{"type":"item.completed","item":{"type":"agent_message","text":"Let me look."}}""",
        """{"type":"item.completed","item":{"type":"agent_message","text":"It works like this."}}""",
        """{"type":"turn.completed"}"""
      )
    val events = Fixtures.replay(CodexStreamParser(Fixtures.activity()), lines)
    assertEquals(AgentEvent.Finished("It works like this.", null), events.last())
    assertTrue(AgentEvent.TextDelta("\n\n") in events)
  }

  @Test
  fun `turn failure fails, a transient error is only progress`() {
    val lines =
      listOf(
        """{"type":"error","message":"Reconnecting... 1/5"}""",
        """{"type":"turn.failed","error":{"message":"usage limit reached"}}"""
      )
    val events = Fixtures.replay(CodexStreamParser(Fixtures.activity()), lines)
    assertEquals(listOf(AgentEvent.Progress("Reconnecting... 1/5"), AgentEvent.Failed("usage limit reached")), events)
  }

  @Test
  fun `inner command is unwrapped from the shell`() {
    assertEquals("rg -n Foo", CodexStreamParser.innerCommand("/bin/zsh -lc 'rg -n Foo'"))
    assertEquals("ls", CodexStreamParser.innerCommand("ls"))
  }
}

internal class OpencodeStreamParserTest {
  private val session = SessionId("ses_e3b50f616ffedVG6huKz99f8uH")

  @Test
  fun `real run gives session, tool progress and the text, finished by the exit`() {
    val events = Fixtures.replay(OpencodeStreamParser(Fixtures.activity()), Fixtures.lines("opencode-run.jsonl"))
    assertEquals(
      listOf(
        AgentEvent.SessionStarted(session),
        AgentEvent.Progress("Listing **/main.kt"),
        AgentEvent.Progress("Reading main.kt"),
        AgentEvent.TextDelta("hi"),
        AgentEvent.Finished("hi", session)
      ),
      events
    )
  }

  @Test
  fun `real resume refusing to write still finishes`() {
    val events = Fixtures.replay(OpencodeStreamParser(Fixtures.activity()), Fixtures.lines("opencode-resume.jsonl"))
    val finished = events.last() as AgentEvent.Finished
    assertTrue(finished.text.contains("can't create x.txt"))
  }

  @Test
  fun `error line fails the run with the provider message`() {
    val line =
      """{"type":"error","sessionID":"ses_1","error":{"name":"APIError","data":{"message":"model not supported"}}}"""
    val events =
      Fixtures.replay(
        OpencodeStreamParser(Fixtures.activity()),
        listOf(line),
        ProcessEnd.Exited(code = 1, stderrTail = "")
      )
    assertEquals(
      listOf(AgentEvent.SessionStarted(SessionId("ses_1")), AgentEvent.Failed("model not supported")),
      events
    )
  }
}

internal class CopilotStreamParserTest {
  @Test
  fun `real prompt run streams deltas once and takes the session id from the result`() {
    val events = Fixtures.replay(CopilotStreamParser(Fixtures.activity()), Fixtures.lines("copilot-prompt.jsonl"))
    val session = SessionId("e2e2ccd6-53a3-4716-a5a6-26abc8afb451")
    assertEquals(
      listOf(
        AgentEvent.Progress("Reading main.kt"),
        AgentEvent.TextDelta("hi"),
        AgentEvent.SessionStarted(session),
        AgentEvent.Finished("hi", session)
      ),
      events
    )
  }

  @Test
  fun `unstreamed message is a whole block`() {
    val line = """{"type":"assistant.message","data":{"messageId":"m1","content":"Hello"}}"""
    assertEquals(listOf(StreamSignal.TextBlock("Hello")), CopilotStreamParser(Fixtures.activity()).parse(line))
  }

  @Test
  fun `failing exit uses the last session error`() {
    val lines = listOf("""{"type":"session.error","data":{"message":"Not authenticated"}}""")
    val events =
      Fixtures.replay(CopilotStreamParser(Fixtures.activity()), lines, ProcessEnd.Exited(code = 1, stderrTail = "x"))
    assertEquals(AgentEvent.Failed("Not authenticated"), events.last())
  }
}

/** Gemini CLI is not installed here; these lines follow its documented stream-json events. */
internal class GeminiStreamParserTest {
  @Test
  fun `documented stream gives session, progress, deltas and the result`() {
    val lines =
      listOf(
        """{"type":"init","timestamp":"t","session_id":"g-1","model":"gemini-2.5-pro"}""",
        """{"type":"message","role":"user","content":"hi"}""",
        """{"type":"tool_use","tool_name":"read_file","tool_id":"r1","parameters":{"file_path":"src/App.kt"}}""",
        """{"type":"tool_result","tool_id":"r1","status":"success","output":"..."}""",
        """{"type":"message","role":"assistant","content":"Hel","delta":true}""",
        """{"type":"message","role":"assistant","content":"lo","delta":true}""",
        """{"type":"result","status":"success","stats":{}}"""
      )
    val events = Fixtures.replay(GeminiStreamParser(Fixtures.activity()), lines)
    assertEquals(
      listOf(
        AgentEvent.SessionStarted(SessionId("g-1")),
        AgentEvent.Progress("Reading src/App.kt"),
        AgentEvent.TextDelta("Hel"),
        AgentEvent.TextDelta("lo"),
        AgentEvent.Finished("Hello", SessionId("g-1"))
      ),
      events
    )
  }

  @Test
  fun `error result fails`() {
    val line = """{"type":"result","status":"error","error":{"type":"FatalError","message":"quota"}}"""
    assertEquals(
      listOf(AgentEvent.Failed("quota")),
      Fixtures.replay(GeminiStreamParser(Fixtures.activity()), listOf(line))
    )
  }
}
