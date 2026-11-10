package dev.avi.walkthrough.voice

import com.intellij.openapi.Disposable
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.service
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.voice.glic.GlicVoiceEngine

/**
 * The project's hands-free voice conversation, on whichever [VoiceEngine] the settings pick when it starts. While it
 * is active the step narration does not start by itself, so only one voice speaks (see `StepPresenter`).
 */
@Service(Service.Level.PROJECT)
internal class VoiceSession(
  private val project: Project
) : Disposable {
  private val engines by lazy {
    mapOf(
      VoiceEngineKind.GLIC_SUBSCRIPTION to GlicVoiceEngine(project),
      VoiceEngineKind.API_KEY to ApiKeyVoiceEngine(project)
    ).onEach { (_, engine) -> Disposer.register(this, engine) }
  }

  /** The engine that ran last, so its status (or its last error) stays on screen after it stops. */
  @Volatile
  private var lastKind: VoiceEngineKind? = null

  private fun engine(kind: VoiceEngineKind) = engines.getValue(kind)

  val current: VoiceStatus
    get() = lastKind?.let { engine(it).current } ?: VoiceStatus.IDLE

  fun toggle() {
    if (current.state.isActive) {
      stop()
    } else {
      start()
    }
  }

  fun start() {
    val kind = Settings.get().voiceEngine
    lastKind?.takeIf { it != kind }?.let { engine(it).stop() }
    lastKind = kind
    engine(kind).start()
  }

  fun stop() {
    lastKind?.let { engine(it).stop() }
  }

  override fun dispose() = Unit

  companion object {
    fun get(project: Project) = project.service<VoiceSession>()
  }
}
