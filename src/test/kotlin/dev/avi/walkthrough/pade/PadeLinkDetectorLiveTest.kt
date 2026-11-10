package dev.avi.walkthrough.pade

import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import java.nio.file.Path

/** Runs detection against this machine's real PADE state; only with `LIVE=1`. Prints what it finds. */
internal class PadeLinkDetectorLiveTest {
  @Test
  fun `detect against this machine`() {
    assumeTrue(System.getenv("LIVE") == "1", "set LIVE=1 to read this machine's PADE state")
    val projects =
      System
        .getenv("LIVE_PROJECTS")
        ?.split(';')
        ?.filter { it.isNotBlank() }
        ?: listOf("""C:\repositories\avi\pade""", """C:\repositories\avi\ide-code-walkthrough""")
    for (project in projects) {
      val root = Path.of(project)
      val facts = PadeLinkDetector.facts(root, System.getenv())
      println("LIVE $project")
      println("  bridges=${facts.bridges} environmentConversation=${facts.conversationFromEnvironment?.value}")
      println("  launchEvidence=${facts.launchEvidence} isPadeRunning=${facts.isPadeRunning}")
      println("  records=${facts.records}")
      println("  link=${PadeLinkDecision.decide(facts)}")
    }
  }
}
