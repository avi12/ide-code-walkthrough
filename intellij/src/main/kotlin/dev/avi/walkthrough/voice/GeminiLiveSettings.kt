package dev.avi.walkthrough.voice

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.ui.ComboBox
import com.intellij.ui.components.JBPasswordField
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.Cell
import com.intellij.ui.dsl.builder.Panel
import com.intellij.ui.dsl.builder.Row
import com.intellij.ui.dsl.builder.bindItem
import com.intellij.ui.dsl.builder.bindText
import com.intellij.ui.dsl.listCellRenderer.textListCellRenderer
import com.intellij.ui.layout.selectedValueMatches
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.Settings
import dev.avi.walkthrough.voice.glic.GlicLinks
import java.util.concurrent.CompletableFuture

/**
 * The Gemini Live part of the settings page: the engine, then for the API-key engine the key (kept in the password
 * safe), model and voice, and the language both engines speak.
 */
internal object GeminiLiveSettings {
  private const val API_KEYS_URL = "https://aistudio.google.com/apikey"
  private const val PRICING_URL = "https://ai.google.dev/gemini-api/docs/pricing"
  private const val SUBSCRIPTION_NOTE =
    "Runs Gemini Live in your own Chrome, in Gemini's web client, hosted by the Code Walkthrough extension " +
      "(<a href='${GlicLinks.INSTALL_GUIDE}'>install it</a>). Start opens a page in your default browser, which " +
      "must be that Chrome, signed in to Google.<br><b>It rides your Gemini subscription through Google's own web " +
      "client, which Google doesn't offer for this use. Google may suspend or ban an account that uses it.</b> " +
      "Pick your API key instead if you would rather not risk your account."
  private const val API_KEY_NOTE = "Talks through the official Gemini Live API with your own API key, inside the IDE."

  fun group(panel: Panel) {
    val settings = Settings.get()
    panel.group("Gemini Live voice") {
      lateinit var engine: Cell<ComboBox<VoiceEngineKind>>
      row("Runs on:") {
        engine =
          comboBox(VoiceEngineKind.entries, textListCellRenderer { it?.displayName })
            .bindItem({ settings.voiceEngine }, { settings.voiceEngine = it ?: VoiceEngineKind.DEFAULT })
      }
      val isSubscription = engine.component.selectedValueMatches { it == VoiceEngineKind.GLIC_SUBSCRIPTION }
      val isApiKey = engine.component.selectedValueMatches { it == VoiceEngineKind.API_KEY }
      row { comment(SUBSCRIPTION_NOTE) }.visibleIf(isSubscription)
      row { comment(API_KEY_NOTE) }.visibleIf(isApiKey)
      row("API key:") { apiKeyField() }.visibleIf(isApiKey)
      row("Model:") {
        textField()
          .bindText(
            { settings.liveModel.value },
            { settings.liveModel = LiveModel(it.trim().ifEmpty { LiveModel.DEFAULT.value }) }
          ).comment("A Live API model; ${LiveModel.DEFAULT.value} by default")
      }.visibleIf(isApiKey)
      row("Voice:") {
        textField()
          .bindText(
            { settings.liveVoice.value },
            { settings.liveVoice = LiveVoice(it.trim().ifEmpty { LiveVoice.DEFAULT.value }) }
          ).comment("A Gemini prebuilt voice such as ${LiveVoice.DEFAULT.value}, Puck or Charon")
      }.visibleIf(isApiKey)
      row("Language:") {
        comboBox(LiveLanguage.entries, textListCellRenderer { it?.displayName })
          .bindItem({ settings.liveLanguage }, { settings.liveLanguage = it ?: LiveLanguage.ENGLISH })
      }
    }
  }

  /** The key loads off the UI thread and saves off it too; it never touches the settings XML. */
  private fun Row.apiKeyField() {
    var savedKey = ""
    val field = JBPasswordField()
    val typedKey = { String(field.password).trim() }
    val environmentNote =
      if (GeminiKeyStore.environmentKey != null) {
        "<br><b>${GeminiKeyStore.ENVIRONMENT_VARIABLE} is set in the environment and takes precedence.</b>"
      } else {
        "<br>A ${GeminiKeyStore.ENVIRONMENT_VARIABLE} environment variable, if set, takes precedence."
      }
    cell(field)
      .align(AlignX.FILL)
      .comment(
        "Create one at <a href='$API_KEYS_URL'>Google AI Studio › API keys</a>. Usage is billed to the key's " +
          "Google Cloud project under the <a href='$PRICING_URL'>Gemini API pricing</a>; the free tier works with " +
          "lower limits. Kept in the IDE's password safe.$environmentNote"
      ).onReset { field.text = savedKey }
      .onIsModified { typedKey() != savedKey }
      .onApply {
        val key = typedKey()
        savedKey = key
        ApplicationManager.getApplication().executeOnPooledThread {
          GeminiKeyStore.store(key.takeIf { it.isNotEmpty() }?.let(::GeminiApiKey))
        }
      }
    CompletableFuture
      .supplyAsync({ GeminiKeyStore.storedKey()?.value.orEmpty() }, AppExecutorUtil.getAppExecutorService())
      .thenAccept { stored ->
        ApplicationManager.getApplication().invokeLater({
          val isUntouched = typedKey() == savedKey
          savedKey = stored
          if (isUntouched) {
            field.text = stored
          }
        }, ModalityState.any())
      }
  }
}
