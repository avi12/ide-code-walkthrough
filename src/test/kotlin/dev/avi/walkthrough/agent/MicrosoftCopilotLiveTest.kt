package dev.avi.walkthrough.agent

import org.junit.jupiter.api.Assertions.assertNotNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Path
import kotlin.io.path.writeText

/**
 * Asks the real Microsoft Copilot through the tool loop, as the Microsoft account Windows is signed in to. Spends
 * two or three of the account's 50 free messages a day:
 * `LIVE=1 ./gradlew test --tests 'dev.avi.walkthrough.agent.MicrosoftCopilotLiveTest'`.
 */
@EnabledIfEnvironmentVariable(named = "LIVE", matches = "1")
internal class MicrosoftCopilotLiveTest {
  @TempDir
  lateinit var root: Path

  @Test
  fun `explores a tiny project with tools and answers with a walkthrough`() {
    root.resolve("Greeter.kt").writeText("fun greet(name: String) = \"Hello, \" + shout(name)\n")
    root.resolve("Shout.kt").writeText("fun shout(text: String) = text.uppercase() + \"!\"\n")
    val agent =
      TextToolAgent(
        serviceName = "Microsoft Copilot",
        transport =
          MicrosoftCopilotTransport(
            socket = MicrosoftCopilot.socket(),
            tokens = MicrosoftCopilot.tokens,
            allowance = MicrosoftCopilot.allowance
          ),
        tools = ProjectTools(root)::run,
        isCancelled = { false },
        maxRounds = 3
      )
    val events = mutableListOf<AgentEvent>()
    val task = WalkthroughPrompt.question("How does greet build its greeting? Keep it to two short steps.")
    agent.run(task = task, session = null) { batch ->
      batch.forEach { println(it.toString().take(LOG_LENGTH)) }
      events += batch
    }
    val ending = events.last()
    check(ending is AgentEvent.Finished) { "The run did not finish: $ending" }
    assertTrue(events.any { it is AgentEvent.SessionStarted }, "No session started")
    val toolRounds = events.filterIsInstance<AgentEvent.Progress>().filterNot { it.text.startsWith("Asking") }
    assertTrue(toolRounds.isNotEmpty(), "No tool was used")
    assertNotNull(WalkthroughParser.parse(ending.text).walkthrough, "No walkthrough in: ${ending.text}")
  }

  private companion object {
    const val LOG_LENGTH = 400
  }
}
