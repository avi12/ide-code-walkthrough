package dev.avi.walkthrough.pade

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream

/** One bridge conversation over an open byte stream: handshake, one submit, its reply. Holds no platform code. */
internal object PadeBridgeExchange {
  private const val LINE_FEED = '\n'.code
  private const val END_OF_STREAM = -1

  fun run(
    input: InputStream,
    output: OutputStream,
    link: PadeLink.Bridge,
    text: String,
    requestId: Long
  ): PadeReplyOutcome {
    write(output, PadeBridgeProtocol.helloLine(link.token))
    val greetingLine = readLine(input) ?: return PadeReplyOutcome.Failed("PADE refused the bridge token")
    when (val greeting = PadeBridgeProtocol.parseGreeting(greetingLine)) {
      PadeGreeting.Welcome -> {
        Unit
      }

      is PadeGreeting.VersionMismatch -> {
        return PadeReplyOutcome.Failed(
          "PADE speaks bridge protocol ${greeting.protocolVersion}, this plugin ${PadeBridgeProtocol.PROTOCOL_VERSION}"
        )
      }

      PadeGreeting.Unreadable -> {
        return PadeReplyOutcome.Failed("PADE sent an unreadable greeting")
      }
    }
    write(output, PadeBridgeProtocol.submitLine(requestId = requestId, session = link.padeSessionId, text = text))
    val replyLine = readLine(input) ?: return PadeReplyOutcome.Failed("PADE closed the connection before answering")
    return PadeBridgeProtocol.parseSubmitReply(replyLine, requestId)
  }

  private fun write(
    output: OutputStream,
    line: String
  ) {
    output.write(line.toByteArray(Charsets.UTF_8))
    output.flush()
  }

  /** One line without its line feed, or null when the stream ends first. Throws past the line-length cap. */
  internal fun readLine(input: InputStream): String? {
    val line = ByteArrayOutputStream()
    while (true) {
      val byte = input.read()
      if (byte == END_OF_STREAM) {
        return null
      }
      if (byte == LINE_FEED) {
        return line.toString(Charsets.UTF_8).trimEnd('\r')
      }
      val isTooLong = line.size() >= PadeBridgeProtocol.MAXIMUM_LINE_BYTES
      if (isTooLong) {
        throw IOException("PADE sent a line past ${PadeBridgeProtocol.MAXIMUM_LINE_BYTES} bytes")
      }
      line.write(byte)
    }
  }
}
