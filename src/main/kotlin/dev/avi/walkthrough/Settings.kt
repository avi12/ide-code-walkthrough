package dev.avi.walkthrough

import com.intellij.openapi.components.PersistentStateComponent
import com.intellij.openapi.components.Service
import com.intellij.openapi.components.State
import com.intellij.openapi.components.Storage
import com.intellij.openapi.components.service
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.Effort
import dev.avi.walkthrough.agent.api.ApiProvider
import dev.avi.walkthrough.agent.api.BaseUrl
import dev.avi.walkthrough.model.ModelId
import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.model.VoiceName
import dev.avi.walkthrough.voice.LiveLanguage
import dev.avi.walkthrough.voice.LiveModel
import dev.avi.walkthrough.voice.LiveVoice
import dev.avi.walkthrough.voice.VoiceEngineKind

/** How the mic button turns speech into the prompt's text. */
internal enum class MicMode(
  val id: String,
  val displayName: String
) {
  /** Focuses the prompt and opens Windows voice typing (Win+H), which types into it. */
  WINDOWS_VOICE_TYPING("windowsVoiceTyping", "Windows voice typing (Win+H)"),

  /** Toggles a hands-free Gemini Live conversation that drives the walkthrough (see `voice/`). */
  GEMINI_LIVE("geminiLive", "Gemini Live voice conversation"),
  OFF("off", "Off");

  companion object {
    fun byId(id: String) = entries.firstOrNull { it.id == id } ?: WINDOWS_VOICE_TYPING
  }
}

/** The agent the user picked: one CLI, or whichever installed one comes first. */
internal sealed interface AgentChoice {
  data object Auto : AgentChoice

  data class Fixed(
    val kind: AgentKind
  ) : AgentChoice

  val id
    get() =
      when (this) {
        Auto -> AgentKind.AUTO_ID
        is Fixed -> kind.id
      }

  companion object {
    fun byId(id: String) = AgentKind.byId(id)?.let { Fixed(it) } ?: Auto
  }
}

/** The serialized form; only [Settings] reads it, through typed accessors. */
internal class SettingsState {
  var agent: String = AgentKind.AUTO_ID
  var isNarrationEnabled: Boolean = true
  var isNarrationAutoPlay: Boolean = false
  var narrationVoice: String = VoiceName.DEFAULT.value
  var narrationRate: Int = RatePercent.NORMAL.value
  var isMsalFallbackEnabled: Boolean = false
  var micMode: String = MicMode.WINDOWS_VOICE_TYPING.id
  var isPadeReplyEnabled: Boolean = true
  var models: MutableMap<String, String> = HashMap()
  var efforts: MutableMap<String, String> = HashMap()
  var baseUrls: MutableMap<String, String> = HashMap()
  var liveModel: String = LiveModel.DEFAULT.value
  var liveVoice: String = LiveVoice.DEFAULT.value
  var liveLanguage: String = LiveLanguage.ENGLISH.id
  var voiceEngine: String = VoiceEngineKind.DEFAULT.id
}

@Service(Service.Level.APP)
@State(name = "CodeWalkthroughSettings", storages = [Storage("code-walkthrough.xml")])
internal class Settings : PersistentStateComponent<SettingsState> {
  private var current = SettingsState()

  var agent: AgentChoice
    get() = AgentChoice.byId(current.agent)
    set(value) {
      current.agent = value.id
    }

  var isNarrationEnabled: Boolean
    get() = current.isNarrationEnabled
    set(value) {
      current.isNarrationEnabled = value
    }

  var isNarrationAutoPlay: Boolean
    get() = current.isNarrationAutoPlay
    set(value) {
      current.isNarrationAutoPlay = value
    }

  var narrationVoice: VoiceName
    get() = VoiceName(current.narrationVoice.ifBlank { VoiceName.DEFAULT.value })
    set(value) {
      current.narrationVoice = value.value
    }

  var narrationRate: RatePercent
    get() = RatePercent(current.narrationRate.coerceIn(RatePercent.MINIMUM, RatePercent.MAXIMUM))
    set(value) {
      current.narrationRate = value.value
    }

  /** Signs in to the Read Aloud service with the Windows account (MSAL) only when the anonymous route is refused. */
  var isMsalFallbackEnabled: Boolean
    get() = current.isMsalFallbackEnabled
    set(value) {
      current.isMsalFallbackEnabled = value
    }

  var micMode: MicMode
    get() = MicMode.byId(current.micMode)
    set(value) {
      current.micMode = value.id
    }

  var isPadeReplyEnabled: Boolean
    get() = current.isPadeReplyEnabled
    set(value) {
      current.isPadeReplyEnabled = value
    }

  /** The model chosen for [kind], or null for the agent's own default. */
  fun model(kind: AgentKind) = ModelId.ofOrNull(current.models[kind.id])

  fun setModel(
    kind: AgentKind,
    model: ModelId?
  ) {
    if (model == null) {
      current.models.remove(kind.id)
    } else {
      current.models[kind.id] = model.value
    }
  }

  /** The address the user set for [provider], or its default; null for one with neither (an unset custom endpoint). */
  fun baseUrl(provider: ApiProvider) = BaseUrl.ofOrNull(current.baseUrls[provider.id]) ?: provider.defaultBaseUrl

  fun setBaseUrl(
    provider: ApiProvider,
    url: BaseUrl?
  ) {
    if (url == null) {
      current.baseUrls.remove(provider.id)
    } else {
      current.baseUrls[provider.id] = url.value
    }
  }

  fun effort(kind: AgentKind) = Effort.byId(current.efforts[kind.id])?.takeIf { it in Effort.supported(kind) }

  fun setEffort(
    kind: AgentKind,
    effort: Effort?
  ) {
    if (effort == null) {
      current.efforts.remove(kind.id)
    } else {
      current.efforts[kind.id] = effort.id
    }
  }

  var liveModel: LiveModel
    get() = LiveModel(current.liveModel.trim().ifEmpty { LiveModel.DEFAULT.value })
    set(value) {
      current.liveModel = value.value
    }

  var liveVoice: LiveVoice
    get() = LiveVoice(current.liveVoice.trim().ifEmpty { LiveVoice.DEFAULT.value })
    set(value) {
      current.liveVoice = value.value
    }

  var liveLanguage: LiveLanguage
    get() = LiveLanguage.byId(current.liveLanguage)
    set(value) {
      current.liveLanguage = value.id
    }

  var voiceEngine: VoiceEngineKind
    get() = VoiceEngineKind.byId(current.voiceEngine)
    set(value) {
      current.voiceEngine = value.id
    }

  override fun getState() = current

  override fun loadState(state: SettingsState) {
    current = state
  }

  companion object {
    fun get() = service<Settings>()
  }
}
