<script lang="ts">
  import { needsSignIn, personName, PROVIDER_NAMES, voiceProvider } from "@ide-code-walkthrough/shared";
  import type { VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
  import { providerIconFile } from "@/jetbrains/src/view/art/provider-art.ts";
  import { Button, ComboBox, Label, Panel, Reveal, TextField } from "intellij-svelte/components";
  import { runtime } from "intellij-svelte/web-apis";
  import type { SettingsForm, VoiceCatalog } from "#core";

  // Whose voice, as Edge+ asks it in Edge: a provider with its logo, then that provider's voices alone. Any provider
  // can be picked; one with no voices yet says how to get them, and the voice in use stays until it has one.
  // A provider with voices in many languages has too many to scroll through, so its fields are typed in
  const { form, voice, catalog, onpick, reloadCatalog }: {
    form: SettingsForm;
    /** The saved one. */
    voice: VoiceName;
    catalog: VoiceCatalog;
    onpick: (voice: VoiceName) => void;
    /** Lists the voices again, for a provider that has just been signed in to. */
    reloadCatalog: () => Promise<void>;
  } = $props();

  /** The provider picked while it has no voice to use. */
  let browsed = $state.raw<VoiceProvider>();
  /** The voice each provider was last left on, so going to another and back loses nothing. */
  let lastVoices = $state.raw<Partial<Record<VoiceProvider, VoiceName>>>({});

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

  const voiceInUse = $derived(voices.find(choice => choice.name === voice)?.item.text ?? "");

  interface SignInFailure {
    readonly company: VoiceProvider;
    readonly message: string;
  }

  /** The company whose sign-in window is open, and why the last one ended without a sign-in. */
  let signingIn = $state.raw<VoiceProvider>();
  let signInFailure = $state.raw<SignInFailure>();

  async function signIn(company: VoiceProvider) {
    signingIn = company;
    signInFailure = undefined;
    try {
      const result = await form.signIn(company);
      if (result.kind === "signedIn") {
        await reloadCatalog();

        if (provider === company) {
          pickProvider(company);
        }
      } else {
        signInFailure = {
          company,
          message: result.message
        };
      }
    } finally {
      signingIn = undefined;
    }
  }

  const isMissing = $derived(catalog.unavailable.includes(provider));
  const canSignIn = $derived(isMissing && needsSignIn(provider));
  /** What the voice list says while it has none to pick. */
  const emptyHint = $derived(canSignIn ? translate("voices_signed_out", PROVIDER_NAMES[provider]) : "");

  /** The one line under the voices: how the sign-in goes, why there are none, or where the text is sent. */
  const note = $derived.by(() => {
    if (signingIn === provider) {
      return translate("voices_sign_in_waiting");
    }

    if (signInFailure?.company === provider) {
      return signInFailure.message;
    }

    if (canSignIn) {
      return translate("voices_sign_in_note", PROVIDER_NAMES[provider]);
    }

    return translate(isMissing ? "voices_unavailable" : "jb_voice_company_note", PROVIDER_NAMES[provider]);
  });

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

    const wanted = lastVoices[picked] ?? catalog.firstVoiceOf(picked);
    if (wanted === undefined) {
      browsed = picked;
      return;
    }

    lastVoices = {
      ...lastVoices,
      [providerInUse]: voice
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
      iconSrc: runtime.getURL(`${ICON_FOLDER}/${providerIconFile(choice.provider)}`)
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
  <Reveal isOpen={hasLanguageField}>
    <Panel class="row language">
      <Label class="name">{translate("jb_language")}:</Label>
      <TextField
        class="field"
        label={translate("jb_language")}
        onsubmit={({ value }) => pickLanguage(languages.find(language => language.label === value))}
        placeholder={translate("voice_language_placeholder")}
        suggestions={languages.map(language => language.label)}
        value={languages.find(language => language.id === group)?.label ?? ""}
      />
    </Panel>
  </Reveal>
  <Panel class="row">
    <Label class="name">{translate("jb_voice")}:</Label>
    {#if hasLanguageField}
      <TextField
        class="field"
        label={translate("jb_voice")}
        onsubmit={({ value }) => pickListed(voices.find(choice => choice.item.text === value))}
        placeholder={translate("voice_voice_placeholder")}
        suggestions={voices.map(choice => choice.item.text)}
        tooltip={voiceInUse}
        value={voiceInUse}
      />
    {:else}
      <ComboBox
        class="field"
        isCutOffValueInTooltip
        isEnabled={voices.length > 0}
        items={voices.length > 0 ? voices.map(choice => choice.item) : [emptyHint]}
        label={translate("jb_voice")}
        onchange={({ selectedIndex }) => pickListed(voices[selectedIndex])}
        selectedIndex={voices.length > 0 ? voices.findIndex(choice => choice.name === voice) : 0}
      />
    {/if}
  </Panel>
  {#if canSignIn}
    <Panel class="row sign-in">
      <Label class="name" />
      <Button isEnabled={signingIn === undefined} onclick={() => signIn(provider)}>
        {translate("voices_sign_in", PROVIDER_NAMES[provider])}
      </Button>
    </Panel>
  {/if}
  <Label class="help beside-name">{note}</Label>
</Panel>
