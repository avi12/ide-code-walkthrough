package dev.avi.walkthrough.agent

import dev.avi.walkthrough.tts.AccessToken
import dev.avi.walkthrough.tts.AccessTokenSource
import dev.avi.walkthrough.tts.TokenResult
import java.time.Duration
import java.time.Instant

/** Reuses a token for [lifetime], so a run's messages pay for the PowerShell helper once; [invalidate] drops it. */
internal class CachedTokenSource(
  private val source: AccessTokenSource,
  private val lifetime: Duration,
  private val clock: () -> Instant = Instant::now
) : AccessTokenSource {
  private var cached: Pair<AccessToken, Instant>? = null

  @Synchronized
  override fun acquire(): TokenResult {
    val now = clock()
    val fresh = cached?.takeIf { (_, minted) -> Duration.between(minted, now) < lifetime }
    if (fresh != null) {
      return TokenResult.Acquired(fresh.first)
    }
    val result = source.acquire()
    cached = (result as? TokenResult.Acquired)?.let { it.token to now }
    return result
  }

  @Synchronized
  fun invalidate() {
    cached = null
  }
}

/** Remembers that the free daily allowance is spent, so no message is sent until it resets. */
internal class AllowanceGate(
  private val fallbackPause: Duration = Duration.ofHours(1),
  private val clock: () -> Instant = Instant::now
) {
  private var spentUntil: Instant? = null

  /** When the allowance resets, while it is spent; null when messages may be sent. */
  @Synchronized
  fun spentUntil(): Instant? = spentUntil?.takeIf { clock().isBefore(it) }

  /** [resetAt] null (the hub did not say) parks it for [fallbackPause]. */
  @Synchronized
  fun spend(resetAt: Instant?) {
    spentUntil = resetAt ?: clock().plus(fallbackPause)
  }
}
