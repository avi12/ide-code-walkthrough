package dev.avi.walkthrough.agent

/** Replays captured CLI output through a parser and a transcript, the way a real run does. */
internal object Fixtures {
  /** The folder the smoke runs were captured in. */
  const val SMOKE_ROOT =
    """C:\Users\Avi\AppData\Local\Temp\claude\2d6b48979e057f6f\c71f16c2-a999-45a6-8b22-48e0ca0379a2\scratchpad\smoke\proj"""

  fun lines(name: String): List<String> {
    val stream = Fixtures::class.java.getResourceAsStream(name) ?: error("Missing fixture $name")
    return stream.bufferedReader(Charsets.UTF_8).use { it.readLines() }
  }

  fun replay(
    parser: StreamParser,
    lines: List<String>,
    end: ProcessEnd = ProcessEnd.Exited(code = 0, stderrTail = "")
  ): List<AgentEvent> {
    val transcript = RunTranscript()
    val events = lines.flatMap { line -> parser.parse(line).flatMap { transcript.accept(it) } }
    return events + transcript.end(end)
  }

  fun activity() = ToolActivity(SMOKE_ROOT)
}
