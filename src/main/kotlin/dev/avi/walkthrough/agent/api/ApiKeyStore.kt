package dev.avi.walkthrough.agent.api

import com.intellij.credentialStore.CredentialAttributes
import com.intellij.credentialStore.Credentials
import com.intellij.credentialStore.generateServiceName
import com.intellij.ide.passwordSafe.PasswordSafe

/**
 * The key for each [ApiProvider]: its environment variable if set (it wins), otherwise the one saved in the IDE's
 * password safe. Never stored in the settings XML. The password safe can be slow: call these off the EDT.
 */
internal object ApiKeyStore {
  private fun attributes(provider: ApiProvider) =
    CredentialAttributes(generateServiceName("Code Walkthrough", provider.displayName))

  fun environmentKey(provider: ApiProvider): ApiKey? =
    provider.keyVariable
      ?.let(System::getenv)
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.let(::ApiKey)

  fun storedKey(provider: ApiProvider): ApiKey? =
    PasswordSafe.instance
      .getPassword(attributes(provider))
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.let(::ApiKey)

  fun lookup(provider: ApiProvider): ApiKey? = environmentKey(provider) ?: storedKey(provider)

  /** Saves [key], or forgets the saved one when null. */
  fun store(
    provider: ApiProvider,
    key: ApiKey?
  ) {
    PasswordSafe.instance.set(attributes(provider), key?.let { Credentials(provider.displayName, it.value) })
  }
}
