package dev.avi.walkthrough.pade

import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

internal class PadeLinkDecisionTest {
  private val now = Instant.parse("2026-11-10T12:00:00Z")

  private val nothing =
    DetectionFacts(
      bridges = emptyList(),
      conversationFromEnvironment = null,
      launchEvidence = emptySet(),
      isPadeRunning = false,
      records = emptyList(),
      now = now
    )

  private fun bridge(
    session: String,
    updatedAt: Instant,
    isWriterAlive: Boolean
  ) = BridgeCandidate(
    file =
      PadeBridgeFile(
        projectRoot = """C:\repositories\avi\pade""",
        endpoint = PadeEndpoint("""\\.\pipe\pade-ide-bridge-$session"""),
        token = PadeToken("token"),
        processId = 1,
        session = PadeSessionId(session),
        agent = AgentKind.CODEX,
        conversationId = SessionId("conversation-$session"),
        updatedAt = updatedAt
      ),
    isWriterAlive = isWriterAlive
  )

  private fun record(
    id: String,
    age: Duration,
    agent: AgentKind = AgentKind.CLAUDE
  ) = PadeSessionRecord(SessionId(id), agent, now - age)

  @Test
  fun `nothing tying the project to PADE is no link`() {
    assertNull(PadeLinkDecision.decide(nothing))
  }

  @Test
  fun `old records alone are no link`() {
    val facts = nothing.copy(records = listOf(record("a", Duration.ofMinutes(5))))

    assertNull(PadeLinkDecision.decide(facts))
  }

  @Test
  fun `the newest live bridge wins over everything`() {
    val facts =
      nothing.copy(
        bridges =
          listOf(
            bridge("old", now - Duration.ofHours(2), isWriterAlive = true),
            bridge("new", now - Duration.ofMinutes(1), isWriterAlive = true),
            bridge("dead", now, isWriterAlive = false)
          ),
        conversationFromEnvironment = SessionId("a"),
        records = listOf(record("a", Duration.ofMinutes(1)))
      )

    val link = PadeLinkDecision.decide(facts)

    assertEquals(PadeSessionId("new"), (link as PadeLink.Bridge).padeSessionId)
  }

  @Test
  fun `the agent terminal the IDE started from is resumed`() {
    val facts =
      nothing.copy(
        conversationFromEnvironment = SessionId("a"),
        launchEvidence = setOf(LaunchEvidence.AGENT_TERMINAL_ENVIRONMENT),
        records = listOf(record("a", Duration.ofDays(3)), record("b", Duration.ofMinutes(1)))
      )

    assertEquals(PadeLink.Resume(SessionId("a"), AgentKind.CLAUDE), PadeLinkDecision.decide(facts))
  }

  @Test
  fun `an agent terminal of another project falls back to this project's newest record`() {
    val facts =
      nothing.copy(
        conversationFromEnvironment = SessionId("elsewhere"),
        launchEvidence = setOf(LaunchEvidence.AGENT_TERMINAL_ENVIRONMENT),
        records = listOf(record("b", Duration.ofDays(2)))
      )

    assertEquals(PadeLink.Resume(SessionId("b"), AgentKind.CLAUDE), PadeLinkDecision.decide(facts))
  }

  @Test
  fun `a bridge whose PADE quit resumes its conversation`() {
    val facts = nothing.copy(bridges = listOf(bridge("dead", now - Duration.ofHours(1), isWriterAlive = false)))

    assertEquals(PadeLink.Resume(SessionId("conversation-dead"), AgentKind.CODEX), PadeLinkDecision.decide(facts))
  }

  @Test
  fun `a bridge past retention is ignored`() {
    val tooOld = now - PadeLinkDecision.RECORD_RETENTION - Duration.ofMinutes(1)
    val facts = nothing.copy(bridges = listOf(bridge("dead", tooOld, isWriterAlive = false)))

    assertNull(PadeLinkDecision.decide(facts))
  }

  @Test
  fun `a PADE launched IDE resumes the newest record within retention`() {
    val facts =
      nothing.copy(
        launchEvidence = setOf(LaunchEvidence.PADE_APP_ENVIRONMENT),
        records =
          listOf(
            record("older", Duration.ofDays(3)),
            record("newer", Duration.ofDays(1), AgentKind.CODEX),
            record("expired", Duration.ofDays(15))
          )
      )

    assertEquals(PadeLink.Resume(SessionId("newer"), AgentKind.CODEX), PadeLinkDecision.decide(facts))
  }

  @Test
  fun `a running PADE alone needs recent activity`() {
    val recent = nothing.copy(isPadeRunning = true, records = listOf(record("a", Duration.ofHours(1))))
    val stale = nothing.copy(isPadeRunning = true, records = listOf(record("a", Duration.ofHours(9))))

    assertEquals(PadeLink.Resume(SessionId("a"), AgentKind.CLAUDE), PadeLinkDecision.decide(recent))
    assertNull(PadeLinkDecision.decide(stale))
  }
}
