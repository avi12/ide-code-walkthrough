<script lang="ts">
  import { AccountState, personName, PROVIDER_NAMES, voiceProvider, VoiceProvider } from "@ide-code-walkthrough/shared";
  import type { VoiceCatalog, VoiceName } from "@ide-code-walkthrough/shared";
  import { type SignedInAccount, SignInResultKind, SignOutResultKind } from "@ide-code-walkthrough/shared/node";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { textHtml } from "@/jetbrains/src/view/html.ts";
  import { themedIconUrl } from "@/jetbrains/src/view/art/icons.ts";
  import { ACCOUNT_ICONS, ACTION_ICONS } from "@/jetbrains/src/view/art/themed-art.ts";
  import { browsedProviders } from "@/jetbrains/src/view/memory/swap-memory.ts";
  import { onDestroy } from "svelte";
  import type { Snippet } from "svelte";
  import { Button, ComboBox, HtmlPane, Label, Panel, SvgImage, TextField } from "intellij-svelte/components";
  import type { ProviderIcons, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

  import KeptReveal from "@/jetbrains/entrypoints/shared/common/KeptReveal.svelte";
  import SlidingNote from "@/jetbrains/entrypoints/shared/settings/SlidingNote.svelte";

  const BROWSED = "settings";

  // Whose voice, as Edge+ asks it in Edge: a provider with its logo, then that provider's voices alone. Any provider
  // can be picked; a signed-out one asks for its sign-in and nothing else, and the voice in use stays until it has one.
  // A provider with voices in many languages has too many to scroll through, so its fields are typed in
  const { form, voice: saved, catalog, providerIcons, onpick, onpickcompany, reloadCatalog, children: voiceSettings }: {
    form: SettingsForm;
    /** The saved one. */
    voice: VoiceName;
    catalog: VoiceCatalog;
    /** The companies' logo files, the ones their models have in the chat. */
    providerIcons: ProviderIcons | undefined;
    onpick: (voice: VoiceName) => void;
    /** Another company, with the voice it starts with; without one while it has none to use. */
    onpickcompany: (voice: VoiceName | undefined) => void;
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

  interface AccountFailure {
    readonly company: VoiceProvider;
    readonly message: string;
  }

  /** The company whose sign-in window is open, and why the last sign-in or sign-out did not come about. */
  let signingIn = $state.raw<VoiceProvider>();
  let isSigningOut = $state(false);
  let accountFailure = $state.raw<AccountFailure>();
  let attempt: AbortController | undefined;

  /** Who is signed in to a company; undefined while that is not known. */
  interface ToldAccount {
    readonly company: VoiceProvider;
    readonly account: SignedInAccount | undefined;
  }
  let signedIn = $state.raw<ToldAccount>();

  // Asked for the company in view alone, as its picture is loaded from elsewhere, and again with each new list of the
  // companies, which a sign-in and a sign-out bring
  $effect(() => {
    if (company?.account !== AccountState.SIGNED_IN) {
      return;
    }

    const { provider: asked } = company;
    let isStale = false;
    void form.tellAccount({
      provider: asked,
      onAccount(account) {
        if (!isStale) {
          signedIn = {
            company: asked,
            account
          };
        }
      }
    });
    return () => {
      isStale = true;
    };
  });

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
        signedIn = undefined;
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
      signedIn = undefined;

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

  const account = $derived(company?.account ?? AccountState.NONE);
  /** Until then the provider has no voice, and nothing else to set. */
  const isSignInNeeded = $derived(account === AccountState.REQUIRED);
  const person = $derived.by(() => {
    const isTold = account === AccountState.SIGNED_IN && signedIn?.company === provider;
    return isTold ? signedIn?.account : undefined;
  });

  /** How the provider's sign-in goes, why the last one or its sign-out failed, or what a sign-in is. */
  const accountNote = $derived.by(() => {
    if (signingIn === provider) {
      return translate("voices_sign_in_waiting");
    }

    return accountFailure?.company === provider ? accountFailure.message : company?.signInNote;
  });

  /** Only ChatGPT's voice is one setting of the whole account. */
  const isWholeAccountVoice = $derived(provider === VoiceProvider.CHATGPT && languages.length > 0);

  // The sign-in and all there is about the voice change places as two whole blocks, and a part of the voice's comes and
  // goes with what the provider has. Each is made of what it shows, which it keeps while it slides away
  const signInBlock = $derived(
    isSignInNeeded
      ? {
        company: provider,
        note: accountNote ?? ""
      }
      : undefined
  );
  const voiceBlock = $derived(
    isSignInNeeded
      ? undefined
      : {
        languageField: hasLanguageField
          ? {
            languages,
            value: languages.find(language => language.id === group)?.label ?? ""
          }
          : undefined,
        choices: voices,
        selectedIndex: voices.findIndex(choice => choice.name === voice),
        note: voiceNote(provider),
        wholeAccountNote: isWholeAccountVoice ? translate("jb_voice_account_note") : undefined,
        account: account === AccountState.NONE
          ? undefined
          : {
            company: provider,
            state: account,
            note: accountNote,
            person
          }
      }
  );

  function iconOf(company: VoiceProvider) {
    const iconSrc = providerIcons?.get(company);
    return iconSrc === undefined ? {} : { iconSrc };
  }

  /** Where the text is sent, or why there is no voice to send it to. */
  function voiceNote(company: VoiceProvider) {
    if (languages.length === 0) {
      return translate("voices_unavailable", PROVIDER_NAMES[company]);
    }

    return translate("jb_voice_company_note", PROVIDER_NAMES[company]);
  }

  function pickVoice(picked: VoiceName) {
    browsed = undefined;
    onpick(picked);
  }

  function pickProvider(picked: VoiceProvider) {
    if (picked === providerInUse) {
      browsed = undefined;
      return;
    }

    const wanted = lastVoices[picked] ?? catalog.startingNameOf(picked);
    if (wanted === undefined) {
      browsed = picked;
    } else {
      browsed = undefined;
      lastVoices = {
        ...lastVoices,
        [providerInUse]: saved
      };
    }

    onpickcompany(wanted);
  }

  function pickLanguage(language: VoiceCatalog["languages"][number] | undefined) {
    const first = language === undefined || language.id === group ? undefined : catalog.voicesIn(language.id)[0];
    if (first !== undefined) {
      pickVoice(first.name);
    }
  }
</script>

{#snippet signInButton(company: VoiceProvider)}
  <Button
    iconSrc={themedIconUrl(ACCOUNT_ICONS.SIGN_IN)}
    isEnabled={!isSigningOut}
    onclick={() => signIn({ company })}
  >
    {translate("sign_in", PROVIDER_NAMES[company])}
  </Button>
{/snippet}
{#snippet cancelButton()}
  <Button iconSrc={themedIconUrl(ACTION_ICONS.CANCEL)} onclick={cancelSignIn}>{translate("jb_cancel")}</Button>
{/snippet}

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
  <KeptReveal value={signInBlock}>
    {#snippet children({ company, note })}
      <Panel class="voice-block">
        <Panel class="row">
          <Label class="name" />
          {#if signingIn === undefined}
            {@render signInButton(company)}
          {:else}
            {@render cancelButton()}
          {/if}
        </Panel>
        <HtmlPane class="help beside-name" html={textHtml(note)} />
      </Panel>
    {/snippet}
  </KeptReveal>
  <KeptReveal value={voiceBlock}>
    {#snippet children({ languageField, choices, selectedIndex, note, wholeAccountNote, account })}
      <Panel class="voice-block">
        <KeptReveal value={languageField}>
          {#snippet children(field)}
            <Panel class="row above-field">
              <Label class="name">{translate("jb_language")}:</Label>
              <TextField
                class="field"
                label={translate("jb_language")}
                onsubmit={({ value }) => pickLanguage(field.languages.find(language => language.label === value))}
                placeholder={translate("voice_language_placeholder")}
                suggestions={field.languages.map(language => language.label)}
                value={field.value}
              />
            </Panel>
          {/snippet}
        </KeptReveal>
        {#if choices.length > 0}
          <Panel class="row">
            <Label class="name">{translate("jb_voice")}:</Label>
            <ComboBox
              class="field"
              isCutOffValueInTooltip
              items={choices.map(choice => choice.item)}
              label={translate("jb_voice")}
              onchange={event => {
                const picked = choices[event.selectedIndex];
                if (picked !== undefined) {
                  pickVoice(picked.name);
                }
              }}
              {selectedIndex}
            />
          </Panel>
        {/if}
        <HtmlPane class="help beside-name" html={textHtml(note)} />
        <SlidingNote text={wholeAccountNote} />
        <KeptReveal value={account}>
          {#snippet children({ company, state, note, person })}
            <Panel class="voice-block below-field">
              <Panel class="row">
                <Label class="name">{translate("voices_account")}:</Label>
                {#if signingIn !== undefined}
                  {@render cancelButton()}
                {:else if state === AccountState.OPTIONAL}
                  {@render signInButton(company)}
                {:else}
                  <Button
                    iconSrc={themedIconUrl(ACCOUNT_ICONS.SWITCH)}
                    isEnabled={!isSigningOut}
                    onclick={() => signIn({ company, isAnotherAccount: true })}
                    tooltip={translate("voices_switch_account_note")}
                  >
                    {translate("voices_switch_account")}
                  </Button>
                  <Button
                    iconSrc={themedIconUrl(ACCOUNT_ICONS.SIGN_OUT)}
                    isEnabled={!isSigningOut}
                    onclick={() => signOut(company)}
                    tooltip={translate("voices_disconnect_note")}
                  >
                    {translate("voices_disconnect")}
                  </Button>
                {/if}
              </Panel>
              <KeptReveal value={person}>
                {#snippet children({ name, avatar })}
                  <Panel class="row account-line">
                    <SvgImage class="avatar" label={name} svg={avatar} />
                    <Label class="signed-in-as">{translate("voices_signed_in_as", name)}</Label>
                  </Panel>
                {/snippet}
              </KeptReveal>
              <SlidingNote text={note} />
            </Panel>
          {/snippet}
        </KeptReveal>
        {@render voiceSettings()}
      </Panel>
    {/snippet}
  </KeptReveal>
</Panel>
