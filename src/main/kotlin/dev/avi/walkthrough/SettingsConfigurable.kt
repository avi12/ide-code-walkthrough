package dev.avi.walkthrough

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.options.BoundSearchableConfigurable
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.Cell
import com.intellij.ui.dsl.builder.Panel
import com.intellij.ui.dsl.builder.bindItem
import com.intellij.ui.dsl.builder.bindSelected
import com.intellij.ui.dsl.builder.bindValue
import com.intellij.ui.dsl.builder.labelTable
import com.intellij.ui.dsl.builder.panel
import com.intellij.ui.dsl.builder.selected
import com.intellij.ui.dsl.listCellRenderer.textListCellRenderer
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.agent.AgentKind
import dev.avi.walkthrough.agent.AgentLaunch
import dev.avi.walkthrough.agent.AgentRegistry
import dev.avi.walkthrough.agent.api.ApiKeyStore
import dev.avi.walkthrough.agent.api.ApiProvider
import dev.avi.walkthrough.agent.api.ApiSettingsModel
import dev.avi.walkthrough.model.RatePercent
import dev.avi.walkthrough.ui.SettingsChangeListener
import dev.avi.walkthrough.voice.GeminiLiveSettings
import java.util.concurrent.CompletableFuture
import javax.swing.JCheckBox
import javax.swing.JLabel

class SettingsConfigurable : BoundSearchableConfigurable("Code Walkthrough", "dev.avi.walkthrough.settings") {
  private val settings
    get() = Settings.get()

  /** Detected off the UI thread; null until known, so the agent list shows no install marks meanwhile. */
  @Volatile
  private var detected: Detected? = null

  private data class Detected(
    val installed: Set<AgentKind>,
    val providersWithKey: Set<ApiProvider>
  )

  override fun createPanel() =
    panel {
      agentGroup()
      narrationGroup()
      group("Input and replies") {
        row("Mic button:") {
          comboBox(MicMode.entries, textListCellRenderer { it?.displayName })
            .bindItem({ settings.micMode }, { settings.micMode = it ?: MicMode.WINDOWS_VOICE_TYPING })
            .comment(
              "Voice typing types into the focused prompt (Windows only); Gemini Live talks hands-free and drives " +
                "the walkthrough"
            )
        }
        row {
          checkBox("Offer replying to the PADE session")
            .comment("When the IDE was opened from PADE, replies can continue the conversation there")
            .bindSelected({ settings.isPadeReplyEnabled }, { settings.isPadeReplyEnabled = it })
        }
      }
      ApiAgentSettings.group(this)
      GeminiLiveSettings.group(this)
    }

  override fun apply() {
    super.apply()
    SettingsChangeListener.publish()
  }

  private fun Panel.agentGroup() {
    val choices = listOf<AgentChoice>(AgentChoice.Auto) + AgentKind.entries.map { AgentChoice.Fixed(it) }
    group("Agent") {
      row("Agent:") {
        val combo =
          comboBox(choices, textListCellRenderer { it?.let(::agentLabel) })
            .bindItem({ settings.agent }, { settings.agent = it ?: AgentChoice.Auto })
            .comment(AGENT_COMMENT)
            .component
        CompletableFuture
          .supplyAsync(::detect, AppExecutorUtil.getAppExecutorService())
          .thenAccept { result ->
            detected = result
            ApplicationManager.getApplication().invokeLater({ combo.repaint() }, ModalityState.any())
          }
      }
    }
  }

  private fun detect() =
    Detected(
      installed = AgentRegistry.installed().toSet(),
      providersWithKey = ApiProvider.entries.filter { ApiKeyStore.lookup(it) != null }.toSet()
    )

  private fun apiLabel(
    name: String,
    provider: ApiProvider
  ): String {
    val known = detected ?: return name
    val mark =
      ApiSettingsModel.agentMark(
        provider = provider,
        hasKey = provider in known.providersWithKey,
        hasAddress = settings.baseUrl(provider) != null
      )
    return "$name $mark"
  }

  private fun agentLabel(choice: AgentChoice): String {
    val installed = detected?.installed
    return when (choice) {
      AgentChoice.Auto -> {
        "Auto"
      }

      is AgentChoice.Fixed -> {
        val name = choice.kind.displayName
        val launch = choice.kind.launch
        when {
          launch == AgentLaunch.WebService -> "$name (web, Windows account)"
          launch is AgentLaunch.Api -> apiLabel(name, launch.provider)
          installed == null -> name
          choice.kind in installed -> "$name (installed)"
          else -> "$name (not found)"
        }
      }
    }
  }

  private fun Panel.narrationGroup() {
    group("Narration") {
      lateinit var isEnabled: Cell<JCheckBox>
      row {
        isEnabled =
          checkBox("Read steps aloud")
            .comment("Uses the Microsoft Edge Read Aloud voices")
            .bindSelected({ settings.isNarrationEnabled }, { settings.isNarrationEnabled = it })
      }
      row {
        checkBox("Start reading when a step opens")
          .bindSelected({ settings.isNarrationAutoPlay }, { settings.isNarrationAutoPlay = it })
      }.enabledIf(isEnabled.selected)
      row("Voice:") { VoicePicker(settings).addTo(this) }.enabledIf(isEnabled.selected)
      row("Speed:") {
        slider(RatePercent.MINIMUM, RatePercent.MAXIMUM, RATE_MINOR_TICK, RATE_MAJOR_TICK)
          .labelTable(
            mapOf(
              RatePercent.MINIMUM to JLabel("${RatePercent.MINIMUM}%"),
              RatePercent.NORMAL.value to JLabel("Normal"),
              RatePercent.MAXIMUM to JLabel("+${RatePercent.MAXIMUM}%")
            )
          ).bindValue({ settings.narrationRate.value }, { settings.narrationRate = RatePercent(it) })
          .align(AlignX.FILL)
      }.enabledIf(isEnabled.selected)
      row {
        checkBox("Sign in with the Windows account if needed")
          .comment(
            "Only used if the anonymous Read Aloud route is refused; then the Windows account (MSAL) signs in instead"
          ).bindSelected({ settings.isMsalFallbackEnabled }, { settings.isMsalFallbackEnabled = it })
      }.enabledIf(isEnabled.selected)
    }
  }

  private companion object {
    const val RATE_MINOR_TICK = 10
    const val RATE_MAJOR_TICK = 50
    const val AGENT_COMMENT =
      "Auto picks the agent PADE used, else the first installed CLI; it never picks Microsoft Copilot. " +
        "Microsoft Copilot (copilot.com, not GitHub Copilot) sends the files it asks for to Microsoft's consumer " +
        "service as the Microsoft account Windows is signed in to, and each message spends one of the account's " +
        "50 free messages a day"
  }
}
