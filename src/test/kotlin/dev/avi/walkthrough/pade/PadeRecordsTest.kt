package dev.avi.walkthrough.pade

import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

internal class PadeRecordsTest {
  private val stores =
    AgentStores(
      claudeProjects = """C:\Users\Avi\.claude\projects""",
      codexSessions = """C:\Users\Avi\.codex\sessions""",
      isCaseInsensitive = true
    )

  @Test
  fun `a hook sink state file yields its transcript and agent session`() {
    val text =
      """{"model":"claude-opus-5-5","modelAt":1794300102495,"effort":"medium","effortAt":1794301098786,""" +
        """"transcript":"C:\\Users\\Avi\\.claude\\projects\\C--repositories-avi-pade\\c71f.jsonl",""" +
        """"agentSession":"c71f"}"""

    val state = PadeRecords.parseModelState(text)

    assertEquals("""C:\Users\Avi\.claude\projects\C--repositories-avi-pade\c71f.jsonl""", state?.transcript)
    assertEquals(SessionId("c71f"), state?.agentSession)
  }

  @Test
  fun `an early state file has no transcript yet`() {
    val state = PadeRecords.parseModelState("""{"model":"claude-opus-5","modelAt":1,"effort":null,"effortAt":0}""")

    assertNull(state?.transcript)
  }

  @Test
  fun `garbage is no state`() {
    assertNull(PadeRecords.parseModelState("{not json"))
  }

  @Test
  fun `a Claude transcript names its project folder`() {
    val owner = PadeRecords.ownerOf("""C:\Users\Avi\.claude\projects\C--repositories-avi-pade\x.jsonl""", stores)

    assertTrue(owner is TranscriptOwner.Claude)
    assertTrue(
      PadeRecords.isClaudeProjectOf((owner as TranscriptOwner.Claude).projectName, """C:\repositories\avi\pade""")
    )
    assertFalse(PadeRecords.isClaudeProjectOf(owner.projectName, """C:\repositories\avi\pade\src-tauri"""))
  }

  @Test
  fun `a Codex rollout and a stray file are told apart`() {
    val rollout = """C:\Users\Avi\.codex\sessions\2026\11\10\rollout-2026-11-10T11-00-46-01a1.jsonl"""

    assertEquals(TranscriptOwner.Codex, PadeRecords.ownerOf(rollout, stores))
    assertEquals(TranscriptOwner.Unknown, PadeRecords.ownerOf("""C:\temp\x.jsonl""", stores))
    assertEquals(TranscriptOwner.Unknown, PadeRecords.ownerOf("""C:\Users\Avi\.claude\projects\x.jsonl""", stores))
  }

  @Test
  fun `an interactive Codex rollout yields its id and cwd`() {
    val line =
      """{"timestamp":"2026-11-10T09:00:47Z","type":"session_meta","payload":{"session_id":"01a1","id":"01a1",""" +
        """"cwd":"C:\\repositories\\avi\\pade","source":"cli","base_instructions":{"text":"long"}}}"""

    assertEquals(
      CodexRollout(SessionId("01a1"), """C:\repositories\avi\pade""", isInteractive = true),
      PadeRecords.parseCodexRollout(line)
    )
  }

  @Test
  fun `a codex exec oneshot is not interactive`() {
    val line = """{"type":"session_meta","payload":{"id":"9","cwd":"C:\\x","source":"exec"}}"""

    assertEquals(false, PadeRecords.parseCodexRollout(line)?.isInteractive)
  }

  @Test
  fun `a Copilot workspace yields its cwd`() {
    val yaml = "id: 06c3\n" + """cwd: "C:\repositories\avi\pade"""" + "\nsummary: |-\n  Fix it\n"

    assertEquals("""C:\repositories\avi\pade""", PadeRecords.parseCopilotWorkspaceCwd(yaml))
  }
}
