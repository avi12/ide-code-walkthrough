package dev.avi.walkthrough.voice.glic

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/** Random, URL-safe secrets. */
internal object Secrets {
  private const val TOKEN_BYTES = 32
  private const val CODE_BYTES = 24
  private const val RUN_BYTES = 12

  private val random by lazy { SecureRandom() }

  private fun text(bytes: Int): String {
    val buffer = ByteArray(bytes)
    random.nextBytes(buffer)
    return Base64.getUrlEncoder().withoutPadding().encodeToString(buffer)
  }

  fun token() = BridgeToken(text(TOKEN_BYTES))

  fun pairingCode() = PairingCode(text(CODE_BYTES))

  fun run() = RunId(text(RUN_BYTES))

  /** Compares in constant time, so a guess learns nothing from how long the answer took. */
  fun isSame(
    known: String,
    given: String
  ) = MessageDigest.isEqual(known.toByteArray(Charsets.UTF_8), given.toByteArray(Charsets.UTF_8))
}

/**
 * The per-IDE-run secret the extension sends with every call. It lives only in memory: never logged ([toString] hides
 * it), never in the settings XML, never in a URL.
 */
@JvmInline
internal value class BridgeToken(
  val value: String
) {
  init {
    require(value.isNotBlank()) { "A bridge token cannot be blank" }
  }

  /** True when an `Authorization` header carries this token. */
  fun authorizes(authorization: String?): Boolean {
    val given = authorization?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER) ?: return false
    return Secrets.isSame(known = value, given = given)
  }

  override fun toString() = "BridgeToken(hidden)"

  private companion object {
    const val BEARER = "Bearer "
  }
}

/** The one-time code in the pairing page's address; the extension trades it once for the [BridgeToken]. */
@JvmInline
internal value class PairingCode(
  val value: String
) {
  fun matches(given: String) = Secrets.isSame(known = value, given = given)

  override fun toString() = "PairingCode(hidden)"
}

/** One start of a voice session; the extension's calls name it, so a stale Gemini window learns it is not wanted. */
@JvmInline
internal value class RunId(
  val value: String
)

/** One caption line in Gemini's page, as the extension numbered it (unique per page load). */
@JvmInline
internal value class CaptionLineId(
  val value: String
)

/** A port the bridge listens on. */
@JvmInline
internal value class BridgePort(
  val value: Int
) {
  init {
    require(value in 1..MAXIMUM) { "Port $value is out of range" }
  }

  private companion object {
    const val MAXIMUM = 65_535
  }
}
