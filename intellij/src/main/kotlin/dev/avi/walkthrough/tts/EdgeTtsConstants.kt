package dev.avi.walkthrough.tts

/**
 * Everything the Read Aloud service expects, recovered from Edge itself
 * (`avi/reverse-engineer-edge-tts/research/README.md`).
 */
internal object EdgeTtsConstants {
  /** Baked into msedge.dll; the voice list calls it `trustedclienttoken`, the gateway `Ocp-Apim-Subscription-Key`. */
  const val TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"

  /** The voice list stayed on the old host and still answers a bare GET. */
  const val VOICES_URL = "https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list"

  /** Edge 155 moved synthesis onto this gateway; the old bing.com socket refuses every handshake with 403. */
  const val SYNTHESIZE_URL = "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1"

  private const val EDGE_VERSION = "155.0.4283.45"
  private const val EDGE_MAJOR_VERSION = "155"

  /** Must parse as `1-<version>`; which version hardly matters, a missing one is rejected. */
  const val SEC_MS_GEC_VERSION = "1-$EDGE_VERSION"

  /** The gateway turns down any handshake whose User-Agent does not say `Edg/`. Origin is not checked. */
  const val EDGE_USER_AGENT =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/$EDGE_MAJOR_VERSION.0.0.0 Safari/537.36 Edg/$EDGE_MAJOR_VERSION.0.0.0"

  /** The documented 48 kbit/s mp3 output format; constant bit rate, so bytes map straight to time. */
  const val MP3_OUTPUT_FORMAT = "audio-24khz-48kbitrate-mono-mp3"
  const val MP3_BITS_PER_SECOND = 48_000L

  /** Word boundary offsets arrive in 100 ns ticks, the unit Windows file time (and Sec-MS-GEC) counts in. */
  const val TICKS_PER_MILLISECOND = 10_000L
  const val TICKS_PER_SECOND = 10_000_000L
}
