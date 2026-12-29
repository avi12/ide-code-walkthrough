<script lang="ts">
  import { needsSignIn, personName, PROVIDER_NAMES, voiceProvider, VoiceProvider } from "@ide-code-walkthrough/shared";
  import type { VoiceName } from "@ide-code-walkthrough/shared";
  import { SignInResultKind, SignOutResultKind } from "@ide-code-walkthrough/shared/node";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { textHtml } from "@/jetbrains/src/view/html.ts";
  import { ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
  import { ACCOUNT_ICONS, themedIconFile } from "@/jetbrains/src/view/art/themed-art.ts";
  import { browsedProviders } from "@/jetbrains/src/view/memory/swap-memory.ts";
  import { onDestroy } from "svelte";
  import type { Snippet } from "svelte";
  import { Button, ComboBox, HtmlPane, Label, Panel, Reveal, TextField } from "intellij-svelte/components";
  import { runtime } from "intellij-svelte/web-apis";
  import type { ProviderIcons, SettingsForm, VoiceCatalog } from "#core";

  const BROWSED = "settings";

  // Whose voice, as Edge+ asks it in Edge: a provider with its logo, then that provider's voices alone. Any provider
  // can be picked; a signed-out one asks for its sign-in and nothing else, and the voice in use stays until it has one.
  // A provider with voices in many languages has too many to scroll through, so its fields are typed in
  const { form, voice: saved, catalog, providerIcons, onpick, reloadCatalog, children }: {
    form: SettingsForm;
    /** The saved one. */
    voice: VoiceName;
    catalog: VoiceCatalog;
    /** The companies' logo files, the ones their models have in the chat. */
    providerIcons: ProviderIcons | undefined;
    onpick: (voice: VoiceName) => void;
    /** Lists the voices again, for a provider that has just been signed in to or out of. */
    reloadCatalog: (provider: VoiceProvider) => Promise<void>;
    /** What is set for a voice, shown once there is one: not for a provider still to be signed in to. */
    children: Snippet;
  } = $props();

  /** The provider picked while it has no voice to use. */
  let browsed = $state.raw(browsedProviders.take(BROWSED));
  onDestroy(() => {
    browsedProviders.keep({
      name: BROWSED,
      value: browsed
    });
  });
  /** The voice saved when each provider was last left, so going to another and back loses nothing. */
  let lastVoices = $state.raw<Partial<Record<VoiceProvider, VoiceName>>>({});

  const voice = $derived(catalog.voiceInUse(saved));
  const providerInUse = $derived(voiceProvider(voice));
  const provider = $derived(browsed ?? providerInUse);
  const company = $derived(catalog.companies.find(candidate => candidate.provider === provider));
  const languages = $derived(company?.languages ?? []);
  const group = $derived(catalog.groupOf(voice));
  const hasLanguageField = $derived(company !== undefined && !company.isAnyLanguage && languages.length > 0);

  /** One language's voices, or every voice of a company that needs no language, under a heading for each if there are several. */
  const listedVoices = $derived.by(() => {
    const isAnyLanguage = company?.isAnyLanguage === true;
    return languages
      .filter(language => isAnyLanguage || language.id === group)
      .flatMap(language =>
        catalog.voicesIn(language.id).map((voice, i) => {
          const hasHeading = isAnyLanguage && languages.length > 1 && i === 0;
          return {
            name: voice.name,
            item: {
              text: voice.label,
              ...(hasHeading ? { heading: language.label } : {})
            }
          };
        })
      );
  });

  /** The saved voice is shown by its name also when its company's list could not be had: it is still the one used. */
  const voices = $derived(
    group === undefined && browsed === undefined
      ? [
        {
          name: voice,
          item: {
            text: personName(voice)
          }
        },
        ...listedVoices
      ]
      : listedVoices
  );

  interface SignInBlock {
    readonly company: VoiceProvider;
    readonly note: string;
  }

  interface VoiceBlock {
    /** Whether the provider speaks for an account, which can be changed or let go of. */
    readonly hasAccount: boolean;
    readonly accountNote: string | undefined;
    readonly languages: typeof languages;
    readonly hasLanguageField: boolean;
    readonly choices: typeof voices;
    readonly note: string;
  }

  interface AccountFailure {
    readonly company: VoiceProvider;
    readonly message: string;
  }

  /** The company whose sign-in window is open, and why the last sign-in or sign-out did not come about. */
  let signingIn = $state.raw<VoiceProvider>();
  let isSigningOut = $state(false);
  let accountFailure = $state.raw<AccountFailure>();
  let attempt: AbortController | undefined;

  /** Lets go of the sign-in at once, whatever it is waiting for, and closes its window. */
  function cancelSignIn() {
    attempt?.abort();
    attempt = undefined;
    signingIn = undefined;
  }

  async function signIn({ company, isAnotherAccount = false }: { company: VoiceProvider; isAnotherAccount?: boolean }) {
    const current = new AbortController();
    attempt = current;
    signingIn = company;
    accountFailure = undefined;
    try {
      const result = await form.signIn({
        provider: company,
        signal: current.signal,
        isAnotherAccount
      });
      if (current.signal.aborted) {
        return;
      }

      if (result.kind === SignInResultKind.SIGNED_IN) {
        await reloadCatalog(company);

        if (provider === company) {
          pickProvider(company);
        }
      } else {
        accountFailure = {
          company,
          message: result.message
        };
      }
    } finally {
      if (attempt === current) {
        attempt = undefined;
        signingIn = undefined;
      }
    }
  }

  async function signOut(company: VoiceProvider) {
    isSigningOut = true;
    accountFailure = undefined;
    try {
      const result = await form.signOut(company);
      if (result.kind === SignOutResultKind.FAILED) {
        accountFailure = {
          company,
          message: result.message
        };
      }

      await reloadCatalog(company);
    } finally {
      isSigningOut = false;
    }
  }

  const isMissing = $derived(catalog.unavailable.includes(provider));
  const canSignIn = $derived(isMissing && needsSignIn(provider));

  // The sign-in and all there is about the voice change places as two whole blocks. The one that slides away keeps what
  // it showed: the provider picked meanwhile has nothing to put in it
  let lastSignIn: SignInBlock = {
    company: VoiceProvider.CLAUDE,
    note: ""
  };
  const signInBlock = $derived.by(() => {
    if (canSignIn) {
      lastSignIn = {
        company: provider,
        note: signInNote(provider)
      };
    }

    return lastSignIn;
  });

  let lastVoice: VoiceBlock = {
    hasAccount: false,
    accountNote: undefined,
    languages: [],
    hasLanguageField: false,
    choices: [],
    note: ""
  };
  const voiceBlock = $derived.by(() => {
    if (!canSignIn) {
      lastVoice = {
        hasAccount: needsSignIn(provider),
        accountNote: accountNote(provider),
        languages,
        hasLanguageField,
        choices: voices,
        note: voiceNote(provider)
      };
    }

    return lastVoice;
  });


  function iconOf(company: VoiceProvider) {
    const iconSrc = providerIcons?.get(company);
    return iconSrc === undefined ? {} : { iconSrc };
  }

  /** How the company's sign-in goes, or why the last one or its sign-out failed. */
  function accountNote(company: VoiceProvider) {
    if (signingIn === company) {
      return translate("voices_sign_in_waiting");
    }

    return accountFailure?.company === company ? accountFailure.message : undefined;
  }

  /** How the sign-in goes, or what it is. */
  function signInNote(company: VoiceProvider) {
    return accountNote(company) ?? translate("voices_sign_in_note", PROVIDER_NAMES[company]);
  }

  /** Where the text is sent, or why there is no voice to send it to. */
  function voiceNote(company: VoiceProvider) {
    if (isMissing) {
      return translate("voices_unavailable", PROVIDER_NAMES[company]);
    }

    const isAccountVoice = company === VoiceProvider.CHATGPT;
    return translate(isAccountVoice ? "jb_voice_account_note" : "jb_voice_company_note", PROVIDER_NAMES[company]);
  }

  function pickVoice(picked: VoiceName) {
    browsed = undefined;
    onpick(picked);
  }

  /** Text that is no voice picks nothing: the field goes back to the one in use by itself. */
  function pickListed(choice: (typeof voices)[number] | undefined) {
    if (choice !== undefined) {
      pickVoice(choice.name);
    }
  }

  function pickProvider(picked: VoiceProvider) {
    if (picked === providerInUse) {
      browsed = undefined;
      return;
    }

    const wanted = lastVoices[picked] ?? catalog.startingNameOf(picked);
    if (wanted === undefined) {
      browsed = picked;
      return;
    }

    lastVoices = {
      ...lastVoices,
      [providerInUse]: saved
    };
    pickVoice(wanted);
  }

  function pickLanguage(language: VoiceCatalog["languages"][number] | undefined) {
    const first = language === undefined || language.id === group ? undefined : catalog.voicesIn(language.id)[0];
    if (first !== undefined) {
      pickVoice(first.name);
    }
  }
</script>

<Panel class="row">
  <Label class="name">{translate("jb_voice_provider")}:</Label>
  <ComboBox
    class="field"
    items={catalog.companies.map(choice => ({
      text: choice.label,
      ...iconOf(choice.provider)
    }))}
    label={translate("jb_voice_provider")}
    onchange={({ selectedIndex }) => {
      const picked = catalog.companies[selectedIndex];
      if (picked !== undefined) {
        pickProvider(picked.provider);
      }
    }}
    selectedIndex={catalog.companies.findIndex(choice => choice.provider === provider)}
  />
</Panel>
<Panel class="voice-fields">
  <Reveal isOpen={canSignIn}>
    <Panel class="voice-block">
      <Panel class="row">
        <Label class="name" />
        {#if signingIn === undefined}
          <Button
            iconSrc={runtime.getURL(`${ICON_FOLDER}/${themedIconFile(ACCOUNT_ICONS.SIGN_IN)}`)}
            isEnabled={!isSigningOut}
            onclick={() => signIn({ company: signInBlock.company })}
          >
            {translate("voices_sign_in", PROVIDER_NAMES[signInBlock.company])}
          </Button>
        {:else}
          <Button onclick={cancelSignIn}>{translate("jb_cancel")}</Button>
        {/if}
      </Panel>
      <HtmlPane class="help beside-name" html={textHtml(signInBlock.note)} />
    </Panel>
  </Reveal>
  <Reveal isOpen={!canSignIn}>
    <Panel class="voice-block">
      <Reveal isOpen={voiceBlock.hasAccount}>
        <Panel class="voice-block above-field">
          <Panel class="row">
            <Label class="name">{translate("voices_account")}:</Label>
            {#if signingIn === undefined}
              <Button
                iconSrc={runtime.getURL(`${ICON_FOLDER}/${themedIconFile(ACCOUNT_ICONS.SWITCH)}`)}
                isEnabled={!isSigningOut}
                onclick={() => signIn({ company: provider, isAnotherAccount: true })}
                tooltip={translate("voices_switch_account_note")}
              >
                {translate("voices_switch_account")}
              </Button>
              <Button
                iconSrc={runtime.getURL(`${ICON_FOLDER}/${themedIconFile(ACCOUNT_ICONS.SIGN_OUT)}`)}
                isEnabled={!isSigningOut}
                onclick={() => signOut(provider)}
                tooltip={translate("voices_disconnect_note")}
              >
                {translate("voices_disconnect")}
              </Button>
            {:else}
              <Button onclick={cancelSignIn}>{translate("jb_cancel")}</Button>
            {/if}
          </Panel>
          <Reveal isOpen={voiceBlock.accountNote !== undefined}>
            <HtmlPane class="help beside-name" html={textHtml(voiceBlock.accountNote ?? "")} />
          </Reveal>
        </Panel>
      </Reveal>
      <Reveal isOpen={voiceBlock.hasLanguageField}>
        <Panel class="row above-field">
          <Label class="name">{translate("jb_language")}:</Label>
          <TextField
            class="field"
            label={translate("jb_language")}
            onsubmit={({ value }) => pickLanguage(voiceBlock.languages.find(language => language.label === value))}
            placeholder={translate("voice_language_placeholder")}
            suggestions={voiceBlock.languages.map(language => language.label)}
            value={voiceBlock.languages.find(language => language.id === group)?.label ?? ""}
          />
        </Panel>
      </Reveal>
      {#if voiceBlock.choices.length > 0}
        <Panel class="row">
          <Label class="name">{translate("jb_voice")}:</Label>
          <ComboBox
            class="field"
            isCutOffValueInTooltip
            items={voiceBlock.choices.map(choice => choice.item)}
            label={translate("jb_voice")}
            onchange={({ selectedIndex }) => pickListed(voiceBlock.choices[selectedIndex])}
            selectedIndex={voiceBlock.choices.findIndex(choice => choice.name === voice)}
          />
        </Panel>
      {/if}
      <HtmlPane class="help beside-name" html={textHtml(voiceBlock.note)} />
      {@render children()}
    </Panel>
  </Reveal>
</Panel>
