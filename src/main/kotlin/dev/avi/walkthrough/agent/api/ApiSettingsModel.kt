package dev.avi.walkthrough.agent.api

/** What the address field's text means for a provider. */
internal sealed interface AddressInput {
  /** Blank: use the provider's default address. */
  data object UseDefault : AddressInput

  data class Custom(
    val url: BaseUrl
  ) : AddressInput

  data class Invalid(
    val message: String
  ) : AddressInput
}

/** The settings page's rules for one [ApiProvider], free of Swing so they can be tested. */
internal object ApiSettingsModel {
  /** A provider with no default address (a custom endpoint) cannot run without one. */
  fun requiresAddress(provider: ApiProvider) = provider.defaultBaseUrl == null

  fun parseAddress(
    provider: ApiProvider,
    text: String
  ): AddressInput {
    if (text.isBlank()) {
      return if (requiresAddress(provider)) {
        AddressInput.Invalid("${provider.displayName} needs an address")
      } else {
        AddressInput.UseDefault
      }
    }
    val url = BaseUrl.ofOrNull(text) ?: return AddressInput.Invalid("Enter an http:// or https:// address")
    return AddressInput.Custom(url)
  }

  /** Blank text clears the saved key. */
  fun parseKey(text: String): ApiKey? = text.trim().takeIf { it.isNotEmpty() }?.let(::ApiKey)

  fun environmentNote(
    provider: ApiProvider,
    isSet: Boolean
  ): String? {
    val variable = provider.keyVariable ?: return null
    return when {
      isSet -> "Using $variable from the environment"
      else -> "Or set $variable in the environment"
    }
  }

  private fun markFor(
    isSet: Boolean,
    yes: String,
    no: String
  ) = if (isSet) {
    yes
  } else {
    no
  }

  /** The mark after an agent's name in the agent list. */
  fun agentMark(
    provider: ApiProvider,
    hasKey: Boolean,
    hasAddress: Boolean
  ): String =
    when {
      provider.isLocal -> "(local)"
      provider.access == ApiAccess.KEY_REQUIRED -> markFor(hasKey, "(key set)", "(needs key)")
      else -> markFor(hasAddress, "(address set)", "(needs address)")
    }

  /** Whether the chat offers the provider; [hasKey] is only asked when the answer depends on it. */
  fun isOffered(
    provider: ApiProvider,
    hasKey: () -> Boolean,
    hasAddress: () -> Boolean
  ): Boolean =
    when {
      provider.isLocal -> true
      provider.access == ApiAccess.KEY_REQUIRED -> hasKey()
      else -> hasAddress()
    }
}
