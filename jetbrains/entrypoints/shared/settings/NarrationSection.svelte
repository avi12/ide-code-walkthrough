<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
  import { MAX_RATE_PERCENT, MIN_RATE_PERCENT, needsSignIn, NORMAL_RATE, personName, PROVIDER_NAMES, voiceProvider } from "@ide-code-walkthrough/shared";
  import type { VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { Button, CheckBox, ComboBox, Label, Panel, Radio, Reveal, Slider, TextField } from "intellij-svelte/components";
  import { CONFIG_KEYS, PreviewKind } from "#core";
  import type { FormValues, Preview, SaveSetting, SettingsForm, VoiceCatalog } from "#core";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import PreviewPlayer from "@/jetbrains/entrypoints/shared/common/PreviewPlayer.svelte";
  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // Reading the steps aloud: whether, in which voice, how fast, and a sample to hear it by
  const { form, values, catalog, save, reloadCatalog }: {
    form: SettingsForm;
    values: FormValues;
    catalog: VoiceCatalog | undefined;
    save: SaveSetting;
    /** Lists the voices again, for a company that has just been signed in to. */
    reloadCatalog: () => Promise<void>;
  } = $props();

  const RATE_STEP_PERCENT = 10;

  let sample = $state(translate("voice_preview_sample"));
  let preview = $state.raw<Preview>();
  // The text the clip was made from: once the field differs, its one button makes a new clip
  let previewed = $state("");
  /** Where in the sample the clip now playing starts, and how far into the clip the listener is. */
  let startCharacter = $state(0);
  let seconds = 0;
  let isEnded = false;
  let request = 0;

  // The saved voice alone says which company and language are shown, so the page can never show one and use another
  const provider = $derived(voiceProvider(values.narrationVoice));
  const company = $derived(catalog?.companies.find(candidate => candidate.provider === provider));
  const languages = $derived(company?.languages ?? []);
  const group = $derived(catalog?.groupOf(values.narrationVoice));
  const hasLanguageField = $derived(company !== undefined && !company.isAnyLanguage && languages.length > 0);

  /** One language's voices, or every voice of a company that needs no language, each language a heading in the list. */
  const listedVoices = $derived(
    languages
      .filter(language => company?.isAnyLanguage === true || language.id === group)
      .flatMap(language =>
        (catalog?.voicesIn(language.id) ?? []).map((voice, i) => ({
          name: voice.name,
          item: {
            text: voice.label,
            ...(company?.isAnyLanguage === true && i === 0 ? { heading: language.label } : {})
          }
        }))
      )
  );

  /** The saved voice is shown by its name also when its company's list could not be had: it is still the one used. */
  const voices = $derived(
    group === undefined
      ? [
        {
          name: values.narrationVoice,
          item: {
            text: personName(values.narrationVoice)
          }
        },
        ...listedVoices
      ]
      : listedVoices
  );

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

  /** The voice each company was last left on, so going to the other and back loses nothing. */
  let lastVoices = $state.raw<Partial<Record<VoiceProvider, VoiceName>>>({});

  /** A company can be picked when it has a voice to start with: a listed one, or the one it was left on. */
  function canPick(choice: VoiceCatalog["companies"][number]) {
    return choice.provider === provider || choice.languages.length > 0 || lastVoices[choice.provider] !== undefined;
  }

  async function playFrom(character: number) {
    const current = ++request;
    const next = await form.preview(sample.slice(character));
    // A later change asked for another clip meanwhile
    if (current === request) {
      startCharacter = character;
      seconds = 0;
      isEnded = false;
      preview = next;
      previewed = sample;
    }
  }

  function playSample() {
    if (sample.trim() !== "") {
      void playFrom(0);
    }
  }

  /** After a change of voice or speed: carries on from the word being said, or from the start once it has ended. */
  function replay() {
    if (preview?.kind !== PreviewKind.READY) {
      return;
    }

    const word = preview.words.findLast(candidate => candidate.seconds <= seconds);
    void playFrom(isEnded ? 0 : startCharacter + (word?.character ?? 0));
  }

  function onProgress(progress: { seconds: number; isEnded: boolean }) {
    seconds = progress.seconds;
    isEnded = progress.isEnded;
  }

  async function saveAndReplay(change: Parameters<SaveSetting>[0]) {
    await save(change);

    const isHeardAtOnce = change.key === CONFIG_KEYS.NARRATION_VOICE || change.key === CONFIG_KEYS.NARRATION_RATE;
    if (isHeardAtOnce) {
      replay();
    }
  }

  function speedLabel(rate: number) {
    if (rate === NORMAL_RATE) {
      return translate("jb_speed_normal");
    }

    return rate > 0 ? translate("jb_speed_faster", rate) : translate("jb_speed_slower", -rate);
  }

  function pickVoice(voice: VoiceName | undefined) {
    if (voice !== undefined && voice !== values.narrationVoice) {
      void saveAndReplay({
        key: CONFIG_KEYS.NARRATION_VOICE,
        value: voice
      });
    }
  }

  function pickCompany(picked: VoiceProvider) {
    if (picked !== provider) {
      lastVoices = {
        ...lastVoices,
        [provider]: values.narrationVoice
      };
      pickVoice(lastVoices[picked] ?? catalog?.firstVoiceOf(picked));
    }
  }

  function pickLanguage(language: VoiceCatalog["languages"][number] | undefined) {
    if (language !== undefined && language.id !== group) {
      pickVoice(catalog?.voicesIn(language.id)[0]?.name);
    }
  }
</script>

<SectionHeader>{translate("jb_narration")}</SectionHeader>
<Panel class="indented">
  <CheckBox
    isSelected={values.isNarrationEnabled}
    onchange={({ isSelected }) => saveAndReplay({ key: CONFIG_KEYS.NARRATION_ENABLED, value: isSelected })}
  >
    {translate("jb_offer_narration")}
  </CheckBox>
  <Panel class="indented">
    <CheckBox
      isEnabled={values.isNarrationEnabled}
      isSelected={values.isNarrationAutoPlay}
      onchange={({ isSelected }) => saveAndReplay({ key: CONFIG_KEYS.NARRATION_AUTO_PLAY, value: isSelected })}
    >
      {translate("jb_auto_play")}
    </CheckBox>
  </Panel>
  {#if catalog}
    <Panel class="row">
      <Label class="name">{translate("jb_voices_from")}:</Label>
      <Panel class="choices">
        {#each catalog.companies as choice (choice.provider)}
          <Radio
            group={provider}
            isEnabled={canPick(choice)}
            onchange={({ value }) => pickCompany(value)}
            value={choice.provider}
          >
            {choice.label}
          </Radio>
        {/each}
      </Panel>
    </Panel>
    {#each catalog.unavailable as missing (missing)}
      {#if needsSignIn(missing)}
        <Panel class="row">
          <Label class="name" />
          <Button isEnabled={signingIn === undefined} onclick={() => signIn(missing)}>
            {translate("voices_sign_in", PROVIDER_NAMES[missing])}
          </Button>
        </Panel>
        {#if signingIn === missing}
          <Label class="help beside-name">{translate("voices_sign_in_waiting")}</Label>
        {:else if signInFailure?.company === missing}
          <Label class="help beside-name">{signInFailure.message}</Label>
        {:else}
          <Label class="help beside-name">{translate("voices_sign_in_note", PROVIDER_NAMES[missing])}</Label>
        {/if}
      {:else}
        <Label class="help beside-name">{translate("voices_unavailable", PROVIDER_NAMES[missing])}</Label>
      {/if}
    {/each}
    <Panel class="voice-fields">
      <Reveal isOpen={hasLanguageField}>
        <Panel class="row language">
          <Label class="name">{translate("jb_language")}:</Label>
          <ComboBox
            class="field"
            isSearchable
            items={languages.map(language => language.label)}
            label={translate("jb_language")}
            onchange={({ selectedIndex }) => pickLanguage(languages[selectedIndex])}
            selectedIndex={languages.findIndex(language => language.id === group)}
          />
        </Panel>
      </Reveal>
      <Panel class="row">
        <Label class="name">{translate("jb_voice")}:</Label>
        <ComboBox
          class="field"
          isCutOffValueInTooltip
          items={voices.map(voice => voice.item)}
          label={translate("jb_voice")}
          onchange={({ selectedIndex }) => pickVoice(voices[selectedIndex]?.name)}
          selectedIndex={voices.findIndex(voice => voice.name === values.narrationVoice)}
        />
      </Panel>
      <Label class="help beside-name">{translate("jb_voice_company_note", PROVIDER_NAMES[provider])}</Label>
    </Panel>
  {:else}
    <Label class="help">{translate("jb_voices_loading")}</Label>
  {/if}
  <Panel class="row">
    <Label class="name">{translate("jb_speed")}:</Label>
    <Slider
      class="field"
      label={translate("jb_speed")}
      max={MAX_RATE_PERCENT}
      min={MIN_RATE_PERCENT}
      oninput={({ value }) => saveAndReplay({ key: CONFIG_KEYS.NARRATION_RATE, value })}
      step={RATE_STEP_PERCENT}
      value={values.narrationRate}
    />
    <Label class="help">{speedLabel(values.narrationRate)}</Label>
  </Panel>
  <Panel class="row">
    <Label class="name">{translate("jb_preview_text")}:</Label>
    <TextField class="field" label={translate("jb_preview_text")} onsubmit={playSample} bind:value={sample} />
    <!-- Rewind, then play: the clip's own once it is made from this text, otherwise rewind is grayed and play makes one -->
    {#if preview?.kind === PreviewKind.READY && previewed === sample}
      <PreviewPlayer
        audio={preview.audio}
        onprogress={onProgress}
        onrewind={startCharacter === 0 ? undefined : () => playFrom(0)}
      />
    {:else}
      <IconButton
        icon={IdeIcon.RESTART}
        isEnabled={false}
        onclick={() => undefined}
        tooltip={translate(TOOLTIPS.FROM_START)}
      />
      <IconButton icon={IdeIcon.PLAY} onclick={playSample} tooltip={translate("jb_play_preview")} />
    {/if}
  </Panel>
  <Reveal isOpen={preview !== undefined && preview.kind !== PreviewKind.READY}>
    <Panel class="row">
      {#if preview !== undefined && preview.kind !== PreviewKind.READY}
        <Label class="help">{preview.message}</Label>
      {/if}
    </Panel>
  </Reveal>
</Panel>
