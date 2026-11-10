package dev.avi.walkthrough

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.ui.ComboBox
import com.intellij.ui.CollectionComboBoxModel
import com.intellij.ui.ComboboxSpeedSearch
import com.intellij.ui.dsl.builder.AlignX
import com.intellij.ui.dsl.builder.Row
import com.intellij.ui.dsl.listCellRenderer.textListCellRenderer
import dev.avi.walkthrough.model.VoiceName
import dev.avi.walkthrough.tts.LanguageItem
import dev.avi.walkthrough.tts.NarrationService
import dev.avi.walkthrough.tts.VoiceCatalog
import dev.avi.walkthrough.tts.VoiceItem

/**
 * Picks the narration voice by language and then by name, both lists searchable by typing. The lists fill in when the
 * service's voices arrive; until then (or without them) the current voice is the only entry.
 */
internal class VoicePicker(
  private val settings: Settings
) {
  private val languageModel = CollectionComboBoxModel<LanguageItem>()
  private val voiceModel = CollectionComboBoxModel<VoiceItem>()
  private val languageBox = ComboBox(languageModel)
  private val voiceBox = ComboBox(voiceModel)
  private var catalog = VoiceCatalog(emptyList())
  private var isFilling = false

  private val chosen: VoiceName
    get() = voiceModel.selected?.name ?: settings.narrationVoice

  fun addTo(row: Row) {
    languageBox.renderer = textListCellRenderer { it?.label }
    voiceBox.renderer = textListCellRenderer { it?.label }
    ComboboxSpeedSearch.installOn(languageBox)
    ComboboxSpeedSearch.installOn(voiceBox)
    languageBox.addActionListener {
      if (!isFilling) {
        languageChanged()
      }
    }
    show(settings.narrationVoice)
    row
      .cell(languageBox)
      .align(AlignX.FILL)
    row
      .cell(voiceBox)
      .align(AlignX.FILL)
      .onReset { show(settings.narrationVoice) }
      .onIsModified { chosen != settings.narrationVoice }
      .onApply { settings.narrationVoice = chosen }
    NarrationService.get().voices().thenAccept { voices ->
      ApplicationManager.getApplication().invokeLater({
        catalog = VoiceCatalog(voices)
        show(chosen)
      }, ModalityState.any())
    }
  }

  private fun languageChanged() {
    val locale = languageModel.selected?.locale ?: return
    fill(locale = locale, voice = null)
  }

  /** Shows [voice]: its language selected, and that language's voices listed. */
  private fun show(voice: VoiceName) {
    val locale = catalog.localeOf(voice)
    if (locale == null) {
      showUnlisted(voice)
      return
    }
    fill(locale = locale, voice = voice)
  }

  private fun fill(
    locale: String,
    voice: VoiceName?
  ) {
    isFilling = true
    languageModel.replaceAll(catalog.languages)
    languageModel.selectedItem = catalog.languages.firstOrNull { it.locale == locale }
    val voices = catalog.voicesIn(locale)
    voiceModel.replaceAll(voices)
    voiceModel.selectedItem = voices.firstOrNull { it.name == voice } ?: voices.firstOrNull()
    isFilling = false
  }

  /** A voice the list does not have (no list yet, or one typed into the settings file): it stands alone. */
  private fun showUnlisted(voice: VoiceName) {
    isFilling = true
    languageModel.replaceAll(emptyList())
    languageModel.selectedItem = null
    voiceModel.replaceAll(listOf(VoiceItem(voice, voice.value)))
    voiceModel.selectedItem = voiceModel.items.first()
    isFilling = false
  }
}
