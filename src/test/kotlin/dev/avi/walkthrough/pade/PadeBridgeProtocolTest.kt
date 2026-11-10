package dev.avi.walkthrough.pade

import com.google.gson.JsonParser
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.model.SessionId
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.time.Instant

internal class PadeBridgeProtocolTest {
  private val bridgeFile =
    """{"protocolVersion":1,"projectRoot":"C:\\repositories\\avi\\pade",""" +
      """"endpoint":"\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",""" +
      """"token":"d5bf6f1358c4495695e08c8a451dd9db","processId":33200,""" +
      """"session":{"id":"pane-7","agent":"claude","conversationId":"c71f16c2"},"updatedAt":1794300102495}"""

  @Test
  fun `hello carries the version and token on one line`() {
    val line = PadeBridgeProtocol.helloLine(PadeToken("secret"))

    assertTrue(line.endsWith("\n") && line.count { it == '\n' } == 1)
    assertEquals(
      JsonParser.parseString("""{"type":"hello","protocolVersion":1,"token":"secret"}"""),
      JsonParser.parseString(line)
    )
  }

  @Test
  fun `a submit escapes the newlines of its text`() {
    val line = PadeBridgeProtocol.submitLine(requestId = 3, session = PadeSessionId("pane-7"), text = "a\nb")

    assertEquals(1, line.count { it == '\n' })
    assertEquals(
      JsonParser.parseString("""{"type":"submit","requestId":3,"sessionId":"pane-7","text":"a\nb"}"""),
      JsonParser.parseString(line)
    )
  }

  @Test
  fun `greetings parse into their kinds`() {
    assertEquals(PadeGreeting.Welcome, PadeBridgeProtocol.parseGreeting("""{"type":"welcome","protocolVersion":1}"""))
    assertEquals(
      PadeGreeting.VersionMismatch(2),
      PadeBridgeProtocol.parseGreeting("""{"type":"versionMismatch","protocolVersion":2}""")
    )
    assertEquals(
      PadeGreeting.Unreadable,
      PadeBridgeProtocol.parseGreeting("""{"type":"welcome","protocolVersion":2}""")
    )
    assertEquals(PadeGreeting.Unreadable, PadeBridgeProtocol.parseGreeting("busy"))
  }

  @Test
  fun `submit replies map to outcomes`() {
    assertEquals(
      PadeReplyOutcome.Delivered,
      PadeBridgeProtocol.parseSubmitReply("""{"type":"delivered","requestId":4}""", requestId = 4)
    )
    assertEquals(
      PadeReplyOutcome.SessionGone,
      PadeBridgeProtocol.parseSubmitReply("""{"type":"sessionGone","requestId":4}""", requestId = 4)
    )
    assertEquals(
      PadeReplyOutcome.Failed(PadeFailureReason.TOO_LARGE.description),
      PadeBridgeProtocol.parseSubmitReply("""{"type":"failed","requestId":4,"reason":"tooLarge"}""", requestId = 4)
    )
  }

  @Test
  fun `a reply to another request is a failure`() {
    val outcome = PadeBridgeProtocol.parseSubmitReply("""{"type":"delivered","requestId":5}""", requestId = 4)

    assertTrue(outcome is PadeReplyOutcome.Failed)
  }

  @Test
  fun `sanitizing keeps newlines and tabs and drops control characters`() {
    val text = "  first\r\nsecond\rthird\tcolumn\u001b[201~\u0007  "

    assertEquals("first\nsecond\nthird\tcolumn[201~", PadeBridgeProtocol.sanitize(text))
  }

  @Test
  fun `the size limit counts UTF-8 bytes`() {
    val atLimit = "a".repeat(PadeBridgeProtocol.MAXIMUM_TEXT_BYTES)
    val overLimit = "\u05d0".repeat(PadeBridgeProtocol.MAXIMUM_TEXT_BYTES / 2 + 1)

    assertTrue(PadeBridgeProtocol.isWithinSizeLimit(atLimit))
    assertFalse(PadeBridgeProtocol.isWithinSizeLimit(overLimit))
  }

  @Test
  fun `a discovery file parses whole`() {
    val file = PadeBridgeFiles.parse(bridgeFile)

    assertEquals(
      PadeBridgeFile(
        projectRoot = """C:\repositories\avi\pade""",
        endpoint = PadeEndpoint("""\\.\pipe\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda"""),
        token = PadeToken("d5bf6f1358c4495695e08c8a451dd9db"),
        processId = 33200,
        session = PadeSessionId("pane-7"),
        agent = AgentKind.CLAUDE,
        conversationId = SessionId("c71f16c2"),
        updatedAt = Instant.ofEpochMilli(1794300102495)
      ),
      file
    )
  }

  @Test
  fun `a discovery file of another version or missing its session is ignored`() {
    val otherVersion = bridgeFile.replace("\"protocolVersion\":1", "\"protocolVersion\":2")
    val noSession = bridgeFile.replace("\"id\":\"pane-7\",", "")

    assertNull(PadeBridgeFiles.parse(otherVersion))
    assertNull(PadeBridgeFiles.parse(noSession))
  }

  @Test
  fun `an agent PADE knows but the plugin does not stays unknown`() {
    val file = PadeBridgeFiles.parse(bridgeFile.replace("\"agent\":\"claude\"", "\"agent\":\"grok\""))

    assertNull(file?.agent)
  }

  @Test
  fun `only PADE's own pipe names are endpoints`() {
    val pade = PadeEndpoint("""\\.\pipe\pade-ide-bridge-4d9d378c""")
    val ptyHost = PadeEndpoint("""\\.\pipe\pade-pty-host-4d9d""")
    val traversal = PadeEndpoint("""\\.\pipe\pade-ide-bridge-..\x""")
    val socket = PadeEndpoint("/home/avi/.pade/ide-bridge/b.sock")

    assertTrue(PadeBridgeFiles.isBridgeEndpoint(pade, isWindows = true))
    assertFalse(PadeBridgeFiles.isBridgeEndpoint(ptyHost, isWindows = true))
    assertFalse(PadeBridgeFiles.isBridgeEndpoint(traversal, isWindows = true))
    assertTrue(PadeBridgeFiles.isBridgeEndpoint(socket, isWindows = false))
  }
}
