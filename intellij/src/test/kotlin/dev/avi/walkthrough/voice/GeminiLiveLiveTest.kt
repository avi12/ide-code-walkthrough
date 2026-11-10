package dev.avi.walkthrough.voice

import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import java.util.concurrent.CompletableFuture
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Talks to the real Live API with text in and audio out (no mic, no speakers):
 * `LIVE=1 GEMINI_API_KEY=... ./gradlew test --tests 'dev.avi.walkthrough.voice.GeminiLiveLiveTest'`.
 */
@EnabledIfEnvironmentVariable(named = "LIVE", matches = "1")
@EnabledIfEnvironmentVariable(named = "GEMINI_API_KEY", matches = ".+")
internal class GeminiLiveLiveTest {
  private class Recorder : LiveEvents {
    val ready = CompletableFuture<Unit>()
    val turnDone = CompletableFuture<Unit>()
    val toolCall = CompletableFuture<ServerEvent.ToolCall>()
    val closed = CompletableFuture<LiveClosure>()
    val events = ConcurrentLinkedQueue<ServerEvent>()

    override fun onConnection(connection: LiveConnection) {
      if (connection == LiveConnection.READY) {
        ready.complete(Unit)
      }
    }

    override fun onEvent(event: ServerEvent) {
      events += event
      when (event) {
        ServerEvent.TurnComplete -> turnDone.complete(Unit)
        is ServerEvent.ToolCall -> toolCall.complete(event)
        else -> Unit
      }
    }

    override fun onClosed(closure: LiveClosure) {
      closed.complete(closure)
      ready.completeExceptionally(IllegalStateException(closure.reason))
    }
  }

  private fun client(recorder: Recorder): LiveClient {
    val key = checkNotNull(GeminiKeyStore.environmentKey) { "GEMINI_API_KEY is not set" }
    val setup = { handle: ResumeHandle? ->
      LiveMessages.setup(
        SetupOptions(
          model = LiveModel.DEFAULT,
          voice = LiveVoice.DEFAULT,
          systemInstruction = VoiceBrief.instructions(LiveLanguage.ENGLISH),
          tools = VoiceTool.declarations,
          resumeHandle = handle
        )
      )
    }
    return LiveClient(apiKey = key, setup = setup, events = recorder, executor = Executors.newCachedThreadPool())
  }

  @Test
  fun `answers a text turn with audio and a transcript`() {
    val recorder = Recorder()
    val live = client(recorder)
    live.start()
    try {
      recorder.ready.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      live.send(LiveMessages.text(text = "Say only the word hello.", isTurnComplete = true))
      recorder.turnDone.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      val audioBytes = recorder.events.filterIsInstance<ServerEvent.Audio>().sumOf { it.bytes.size }
      assertTrue(audioBytes > 0, "No audio in ${recorder.events}")
      val said = recorder.events.filterIsInstance<ServerEvent.ModelText>().joinToString("") { it.text }
      assertTrue("hello" in said.lowercase(), "Transcript: $said")
    } finally {
      live.close()
    }
  }

  @Test
  fun `calls a walkthrough tool and takes the response`() {
    val recorder = Recorder()
    val live = client(recorder)
    live.start()
    try {
      recorder.ready.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      live.send(LiveMessages.text(text = "Please show me the next step of the walkthrough.", isTurnComplete = true))
      val toolCall = recorder.toolCall.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      val call = toolCall.calls.single()
      assertTrue(call.name == VoiceTool.NEXT_STEP.id, "Called ${call.name}")
      live.send(
        LiveMessages.toolResponse(
          listOf(FunctionResponse(id = call.id, name = call.name, result = "Now on step 2: the router."))
        )
      )
      recorder.turnDone.get(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      assertTrue(!recorder.closed.isDone, "Closed: ${recorder.closed.getNow(null)}")
    } finally {
      live.close()
    }
  }

  private companion object {
    const val TIMEOUT_SECONDS = 45L
  }
}
