package dev.avi.walkthrough

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.ui.ValidationInfo
import com.intellij.ui.components.JBPasswordField
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.Panel
import com.intellij.ui.dsl.builder.Row
import com.intellij.util.concurrency.AppExecutorUtil
import dev.avi.walkthrough.agent.api.AddressInput
import dev.avi.walkthrough.agent.api.ApiKeyStore
import dev.avi.walkthrough.agent.api.ApiProvider
import dev.avi.walkthrough.agent.api.ApiSettingsModel
import java.util.concurrent.CompletableFuture

/** The "API agents" part of the settings page: per provider a key (password safe, never the XML) and an address. */
internal object ApiAgentSettings {
  fun group(panel: Panel) {
    panel.group("API agents") {
      row {
        comment(
          "Keys live in the IDE's password safe, never in the settings file. An environment variable wins over a " +
            "saved key. A blank key forgets the saved one."
        )
      }
      ApiProvider.entries.forEach { provider ->
        row("${provider.displayName} key:") { keyField(provider) }
        row("${provider.displayName} address:") { addressField(provider) }
      }
    }
  }

  private fun Row.keyField(provider: ApiProvider) {
    var savedKey = ""
    val field = JBPasswordField()
    val typedKey = { String(field.password).trim() }
    val cell = cell(field).align(AlignX.FILL)
    ApiSettingsModel
      .environmentNote(provider, isSet = ApiKeyStore.environmentKey(provider) != null)
      ?.let { cell.comment(it) }
    cell
      .onReset { field.text = savedKey }
      .onIsModified { typedKey() != savedKey }
      .onApply {
        val key = typedKey()
        savedKey = key
        ApplicationManager.getApplication().executeOnPooledThread {
          ApiKeyStore.store(provider, ApiSettingsModel.parseKey(key))
        }
      }
    CompletableFuture
      .supplyAsync({ ApiKeyStore.storedKey(provider)?.value.orEmpty() }, AppExecutorUtil.getAppExecutorService())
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

  private fun Row.addressField(provider: ApiProvider) {
    val settings = Settings.get()
    val saved = {
      settings
        .baseUrl(provider)
        ?.takeIf { it != provider.defaultBaseUrl }
        ?.value
        .orEmpty()
    }
    var text = saved()
    val cell = textField().align(AlignX.FILL)
    cell.component.emptyText.text = provider.defaultBaseUrl?.value ?: "http://host:port/v1"
    cell
      .validationOnApply {
        val input = ApiSettingsModel.parseAddress(provider, it.text)
        (input as? AddressInput.Invalid)?.let { invalid -> ValidationInfo(invalid.message, it) }
      }.onReset {
        text = saved()
        cell.component.text = text
      }.onIsModified { cell.component.text.trim() != text }
      .onApply {
        text = cell.component.text.trim()
        val url = (ApiSettingsModel.parseAddress(provider, text) as? AddressInput.Custom)?.url
        settings.setBaseUrl(provider, url)
      }
    cell.component.text = text
  }
}
