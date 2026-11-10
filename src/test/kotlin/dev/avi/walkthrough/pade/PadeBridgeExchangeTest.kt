package dev.avi.walkthrough.pade

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.IOException

internal class PadeBridgeExchangeTest {
  private val link =
    PadeLink.Bridge(
      endpoint = PadeEndpoint("""\\.\pipe\pade-ide-bridge-1"""),
      token = PadeToken("secret"),
      padeSessionId = PadeSessionId("pane-7"),
      agent = null
    )

  private data class Exchanged(
    val outcome: PadeReplyOutcome,
    val sent: String
  )

  private fun exchange(server: String): Exchanged {
    val written = ByteArrayOutputStream()
    val outcome =
      PadeBridgeExchange.run(
        input = ByteArrayInputStream(server.toByteArray(Charsets.UTF_8)),
        output = written,
        link = link,
        text = "why?",
        requestId = 9
      )
    return Exchanged(outcome, written.toString(Charsets.UTF_8))
  }

  @Test
  fun `a welcomed submit is delivered`() {
    val welcome = """{"type":"welcome","protocolVersion":1}"""
    val delivered = """{"type":"delivered","requestId":9}"""
    val exchanged = exchange(welcome + "\n" + delivered + "\n")
    val sentLines = exchanged.sent.lines().filter { it.isNotEmpty() }

    assertEquals(PadeReplyOutcome.Delivered, exchanged.outcome)
    assertEquals(2, sentLines.size)
    assertTrue(sentLines[1].contains(""""sessionId":"pane-7""""))
  }

  @Test
  fun `a closed connection after hello means the token was refused`() {
    val exchanged = exchange("")

    assertEquals(PadeReplyOutcome.Failed("PADE refused the bridge token"), exchanged.outcome)
    assertFalse(exchanged.sent.contains("submit"))
  }

  @Test
  fun `a version mismatch never submits`() {
    val exchanged = exchange("""{"type":"versionMismatch","protocolVersion":2}""" + "\n")

    assertTrue(exchanged.outcome is PadeReplyOutcome.Failed)
    assertFalse(exchanged.sent.contains("submit"))
  }

  @Test
  fun `a gone session is reported`() {
    val exchanged =
      exchange(
        """{"type":"welcome","protocolVersion":1}""" + "\r\n" + """{"type":"sessionGone","requestId":9}""" + "\n"
      )

    assertEquals(PadeReplyOutcome.SessionGone, exchanged.outcome)
  }

  @Test
  fun `an endless line is cut off`() {
    val endless = ByteArrayInputStream(ByteArray(PadeBridgeProtocol.MAXIMUM_LINE_BYTES + 1) { 'a'.code.toByte() })

    assertThrows<IOException> { PadeBridgeExchange.readLine(endless) }
  }
}
