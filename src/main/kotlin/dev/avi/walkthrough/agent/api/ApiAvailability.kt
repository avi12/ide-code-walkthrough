package dev.avi.walkthrough.agent.api

import dev.avi.walkthrough.Settings

/** Which API agents the chat lists. Reads the password safe: call off the EDT. */
internal object ApiAvailability {
  fun isOffered(provider: ApiProvider): Boolean =
    ApiSettingsModel.isOffered(
      provider = provider,
      hasKey = { ApiKeyStore.lookup(provider) != null },
      hasAddress = { Settings.get().baseUrl(provider) != null }
    )
}
