package dev.avi.walkthrough.agent

import dev.avi.walkthrough.tts.AccessToken
import dev.avi.walkthrough.tts.TokenResult
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant

internal class MicrosoftCopilotAccessTest {
  private var now = Instant.parse("2026-11-10T10:00:00Z")

  @Test
  fun `a token is reused while fresh, minted again after its lifetime or when invalidated`() {
    var minted = 0
    val tokens =
      CachedTokenSource(
        source = { TokenResult.Acquired(AccessToken("t${++minted}")) },
        lifetime = Duration.ofMinutes(20),
        clock = { now }
      )
    assertEquals(TokenResult.Acquired(AccessToken("t1")), tokens.acquire())
    now = now.plus(Duration.ofMinutes(19))
    assertEquals(TokenResult.Acquired(AccessToken("t1")), tokens.acquire())
    now = now.plus(Duration.ofMinutes(2))
    assertEquals(TokenResult.Acquired(AccessToken("t2")), tokens.acquire())
    tokens.invalidate()
    assertEquals(TokenResult.Acquired(AccessToken("t3")), tokens.acquire())
  }

  @Test
  fun `an unavailable token is not cached`() {
    var calls = 0
    val tokens =
      CachedTokenSource(source = { TokenResult.Unavailable("no account ${++calls}") }, lifetime = Duration.ofHours(1))
    tokens.acquire()
    assertEquals(TokenResult.Unavailable("no account 2"), tokens.acquire())
  }

  @Test
  fun `a spent allowance blocks until it resets`() {
    val gate = AllowanceGate(fallbackPause = Duration.ofHours(1), clock = { now })
    assertNull(gate.spentUntil())
    val reset = now.plus(Duration.ofHours(14))
    gate.spend(reset)
    assertEquals(reset, gate.spentUntil())
    now = reset
    assertNull(gate.spentUntil())
    gate.spend(resetAt = null)
    assertEquals(now.plus(Duration.ofHours(1)), gate.spentUntil())
  }
}
