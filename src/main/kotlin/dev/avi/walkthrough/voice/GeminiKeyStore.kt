package dev.avi.walkthrough.voice

import com.intellij.credentialStore.CredentialAttributes
import com.intellij.credentialStore.Credentials
import com.intellij.credentialStore.generateServiceName
import com.intellij.ide.passwordSafe.PasswordSafe

/** Where the Gemini key came from: the environment wins, as in the reference. */
internal enum class KeySource { ENVIRONMENT, PASSWORD_SAFE }

internal sealed interface KeyLookup {
  data class Found(
    val key: GeminiApiKey,
    val source: KeySource
  ) : KeyLookup

  data object Missing : KeyLookup
}

/**
 * The Gemini API key: `GEMINI_API_KEY` from the environment if set, otherwise the one saved in the IDE's password
 * safe. Never stored in the settings XML. Reading and writing the password safe can be slow: call these off the EDT.
 */
internal object GeminiKeyStore {
  const val ENVIRONMENT_VARIABLE = "GEMINI_API_KEY"
  private const val USER_NAME = "Gemini API key"

  private val attributes by lazy { CredentialAttributes(generateServiceName("Code Walkthrough", "Gemini Live")) }

  val environmentKey: GeminiApiKey?
    get() =
      System
        .getenv(ENVIRONMENT_VARIABLE)
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?.let(::GeminiApiKey)

  fun lookup(): KeyLookup {
    environmentKey?.let { return KeyLookup.Found(key = it, source = KeySource.ENVIRONMENT) }
    return storedKey()?.let { KeyLookup.Found(key = it, source = KeySource.PASSWORD_SAFE) } ?: KeyLookup.Missing
  }

  fun storedKey(): GeminiApiKey? =
    PasswordSafe.instance
      .getPassword(attributes)
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
      ?.let(::GeminiApiKey)

  /** Saves [key], or forgets the saved one when null. */
  fun store(key: GeminiApiKey?) {
    PasswordSafe.instance.set(attributes, key?.let { Credentials(USER_NAME, it.value) })
  }
}
