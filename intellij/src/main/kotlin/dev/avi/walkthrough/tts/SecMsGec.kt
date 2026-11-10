package dev.avi.walkthrough.tts

import java.security.MessageDigest
import java.time.Instant

/** Seconds from 1601-01-01 (where Windows file time starts) to the Unix epoch. */
private const val WINDOWS_EPOCH_OFFSET_SECONDS = 11_644_473_600L

/** Edge rounds the ticks down to 5 minutes; the gateway accepts the current window and one either side. */
private const val TOKEN_WINDOW_SECONDS = 300L
private const val DIGEST_ALGORITHM = "SHA-256"

/** The `Sec-MS-GEC` token, recomputed per connection. */
@JvmInline
internal value class SecMsGec(
  val value: String
) {
  companion object {
    /** SHA-256 of the 5-minute-rounded Windows file time (in ticks) followed by the trusted client token, upper-hex. */
    fun at(now: Instant): SecMsGec {
      val seconds = now.epochSecond + WINDOWS_EPOCH_OFFSET_SECONDS
      val roundedSeconds = seconds - seconds % TOKEN_WINDOW_SECONDS
      val ticks = roundedSeconds * EdgeTtsConstants.TICKS_PER_SECOND
      val digest =
        MessageDigest
          .getInstance(DIGEST_ALGORITHM)
          .digest("$ticks${EdgeTtsConstants.TRUSTED_CLIENT_TOKEN}".toByteArray(Charsets.US_ASCII))
      return SecMsGec(digest.toHexString().uppercase())
    }
  }
}
