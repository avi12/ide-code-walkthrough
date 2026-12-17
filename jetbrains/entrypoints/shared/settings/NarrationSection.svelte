<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
  import { MAX_RATE_PERCENT, MIN_RATE_PERCENT, NORMAL_RATE } from "@ide-code-walkthrough/shared";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { CheckBox, ComboBox, Label, Panel, Reveal, Slider, TextField } from "intellij-svelte/components";
  import { CONFIG_KEYS, PreviewKind } from "#core";
  import type { FormValues, Preview, SaveSetting, SettingsForm, VoiceCatalog } from "#core";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import PreviewPlayer from "@/jetbrains/entrypoints/shared/common/PreviewPlayer.svelte";
  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // Reading the steps aloud: whether, in which voice, how fast, and a sample to hear it by
  const { form, values, catalog, save }: {
    form: SettingsForm;
    values: FormValues;
    catalog: VoiceCatalog | undefined;
    save: SaveSetting;
  } = $props();

  const RATE_STEP_PERCENT = 10;

  let sample = $state("Hello! This is how I read your code walkthrough.");
  let preview = $state.raw<Preview>();
  // The text the clip was made from: once the field differs, its one button makes a new clip
  let previewed = $state("");
  /** Where in the sample the clip now playing starts, and how far into the clip the listener is. */
  let startCharacter = $state(0);
  let seconds = 0;
  let isEnded = false;
  let request = 0;

  /** The language picked here, until a voice in it is chosen; before that, the saved voice's own. */
  let pickedLocale = $state<string>();

  const languages = $derived(catalog?.languages ?? []);
  const locale = $derived(pickedLocale ?? catalog?.localeOf(values.narrationVoice));
  const voices = $derived(locale ? (catalog?.voicesIn(locale) ?? []) : []);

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
      return "Normal";
    }

    return rate > 0 ? `${rate}% faster` : `${-rate}% slower`;
  }

  function pickLanguage(language: VoiceCatalog["languages"][number] | undefined) {
    if (!language) {
      return;
    }

    pickedLocale = language.locale;
    const [first] = catalog?.voicesIn(language.locale) ?? [];
    if (first) {
      void saveAndReplay({
        key: CONFIG_KEYS.NARRATION_VOICE,
        value: first.name
      });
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
  {#if languages.length > 0}
    <Panel class="row">
      <Label class="name">{translate("jb_language")}:</Label>
      <TextField
        class="field"
        label={translate("jb_language")}
        onsubmit={({ value }) => pickLanguage(languages.find(language => language.label === value))}
        placeholder={translate("jb_language_placeholder")}
        suggestions={languages.map(language => language.label)}
        value={languages.find(language => language.locale === locale)?.label ?? ""}
      />
    </Panel>
    <Panel class="row">
      <Label class="name">{translate("jb_voice")}:</Label>
      <ComboBox
        class="field"
        isCutOffValueInTooltip
        items={voices.map(voice => voice.label)}
        label={translate("jb_voice")}
        onchange={({ selectedIndex }) =>
          saveAndReplay({ key: CONFIG_KEYS.NARRATION_VOICE, value: voices[selectedIndex]?.name })}
        selectedIndex={voices.findIndex(voice => voice.name === values.narrationVoice)}
      />
    </Panel>
  {:else}
    <Label>{translate("jb_voices_loading")}</Label>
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
