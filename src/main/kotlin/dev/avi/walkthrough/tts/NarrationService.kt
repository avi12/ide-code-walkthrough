package dev.avi.walkthrough.tts

import com.github.benmanes.caffeine.cache.Caffeine
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.diagnostic.logger
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.model.VoiceName
import java.util.concurrent.CompletableFuture

/** What the UI gets back from [NarrationService.narrate]; failures are values, never exceptions. */
internal sealed interface NarrationOutcome {
  data class Ready(
    val clip: NarrationClip
  ) : NarrationOutcome

  data object Disabled : NarrationOutcome

  data class Failed(
    val message: String
  ) : NarrationOutcome
}

/** Narrates text with the voice and rate from [Settings], off the UI thread, remembering recent clips. */
@Service(Service.Level.APP)
internal class NarrationService {
  private val engine by lazy { EdgeTtsEngine(isSignInAllowed = { Settings.get().isMsalFallbackEnabled }) }

  /** Keyed by the request itself (text, voice, rate); holds futures so identical calls in flight share one. */
  private val clips =
    Caffeine
      .newBuilder()
      .maximumSize(MAX_CACHED_CLIPS)
      .build<NarrationRequest, CompletableFuture<NarrationOutcome>>()

  fun narrate(text: String): CompletableFuture<NarrationOutcome> {
    val settings = Settings.get()
    if (!settings.isNarrationEnabled) {
      return CompletableFuture.completedFuture(NarrationOutcome.Disabled)
    }
    return speak(NarrationRequest(text = text, voice = settings.narrationVoice, rate = settings.narrationRate))
  }

  /** Synthesizes [request] whether or not narration is on in the settings (e.g. the voice engine's spoken nudges). */
  fun speak(request: NarrationRequest): CompletableFuture<NarrationOutcome> {
    val future =
      clips.get(request) {
        onPooledThread { synthesize(request) }
          .exceptionally { error -> NarrationOutcome.Failed(describe(error)) }
      }
    // A failure is not worth remembering: the next call tries again
    future.thenAccept { outcome ->
      val isReady = outcome is NarrationOutcome.Ready
      if (!isReady) {
        clips.asMap().remove(request, future)
      }
    }
    return future
  }

  /** The service's voices (the engine keeps the list once fetched); empty when the list cannot be had. */
  fun voices(): CompletableFuture<List<VoiceName>> =
    onPooledThread {
      when (val result = engine.voiceList()) {
        is VoiceListResult.Voices -> result.voices.map { it.shortName }
        is VoiceListResult.Failed -> emptyList<VoiceName>().also { LOG.warn("Read Aloud voice list: ${result.reason}") }
      }
    }.exceptionally { error -> emptyList<VoiceName>().also { LOG.warn("Read Aloud voice list: ${describe(error)}") } }

  private fun synthesize(request: NarrationRequest): NarrationOutcome =
    when (val outcome = engine.speak(request)) {
      is SynthesisOutcome.Spoken -> NarrationOutcome.Ready(outcome.clip)
      is SynthesisOutcome.Refused -> NarrationOutcome.Failed(outcome.reason).also { LOG.warn(outcome.reason) }
      is SynthesisOutcome.Failed -> NarrationOutcome.Failed(outcome.reason).also { LOG.warn(outcome.reason) }
    }

  private fun <T> onPooledThread(work: () -> T): CompletableFuture<T> =
    CompletableFuture.supplyAsync(work, AppExecutorUtil.getAppExecutorService())

  private fun describe(error: Throwable): String {
    val cause = error.cause ?: error
    return cause.message ?: cause.javaClass.simpleName
  }

  companion object {
    private const val MAX_CACHED_CLIPS = 64L
    private val LOG = logger<NarrationService>()

    fun get() = service<NarrationService>()
  }
}
