<script lang="ts">
  import { onDestroy } from "svelte";
  import { directionOfText, translate } from "@ide-code-walkthrough/shared/i18n";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
  import { MAX_RATE_PERCENT, MIN_RATE_PERCENT, NORMAL_RATE, voiceProvider } from "@ide-code-walkthrough/shared";
  import type { VoiceCatalog, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
  import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { CheckBox, Label, Panel, Slider, TextField } from "intellij-svelte/components";
  import { PreviewPlayback } from "@/jetbrains/src/audio/preview-playback.svelte.ts";
  import { PreviewKind } from "@/jetbrains/src/settings/settings-form.ts";
  import type { FormValues, Preview, ProviderIcons, SaveSetting, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import OutputField from "@/jetbrains/entrypoints/shared/settings/OutputField.svelte";
  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";
  import SlidingNote from "@/jetbrains/entrypoints/shared/settings/SlidingNote.svelte";
  import VoiceFields from "@/jetbrains/entrypoints/shared/settings/VoiceFields.svelte";

  // Reading the steps aloud: whether, in which voice, how fast, and a sample to hear it by
  const { form, values, catalog, providerIcons, save, reloadCatalog }: {
    form: SettingsForm;
    values: FormValues;
    catalog: VoiceCatalog | undefined;
    providerIcons: ProviderIcons | undefined;
    save: SaveSetting;
    /** Lists the voices again, for a company that has just been signed in to or out of. */
    reloadCatalog: () => Promise<void>;
  } = $props();

  const RATE_STEP_PERCENT = 10;

  let sample = $state(translate("voice_preview_sample"));
  let preview = $state.raw<Preview>();
  // The text the clip was made from: once the field differs, its one button makes a new clip
  let previewed = $state("");
  /** Where in the sample the clip now playing starts. */
  let startCharacter = 0;
  let request = 0;
  const player = new PreviewPlayback();
  onDestroy(() => player.stop());

  /** Whether the clip is of the text in the field. */
  const hasClip = $derived(preview?.kind === PreviewKind.READY && previewed === sample);
  $effect(() => {
    if (!hasClip) {
      player.stop();
    }
  });
  const playTooltip = $derived.by(() => {
    if (!hasClip) {
      return translate("jb_play_preview");
    }

    return translate(player.isPlaying ? TOOLTIPS.PAUSE : TOOLTIPS.PLAY);
  });

  /** Why there is no clip. */
  const failure = $derived(preview?.kind === PreviewKind.FAILED ? preview.message : undefined);

  /** What went wrong is about the voice, speed or sign-in it was tried with. */
  function forgetFailure() {
    if (failure !== undefined) {
      preview = undefined;
    }
  }

  /** The clip of a company whose account changed was made for the one before, which may have another voice. */
  async function reloadVoices(company: VoiceProvider) {
    await reloadCatalog();

    if (voiceProvider(values.narrationVoice) === company) {
      request += 1;
      preview = undefined;
    }

    forgetFailure();
  }

  async function playFrom(character: number) {
    const current = ++request;
    const next = await form.preview(sample.slice(character));
    // A later change asked for another clip meanwhile
    if (current !== request) {
      return;
    }

    startCharacter = character;
    preview = next;
    previewed = sample;

    if (next.kind === PreviewKind.READY) {
      player.start(next.audio);
    }
  }

  function playSample() {
    if (sample.trim() !== "") {
      void playFrom(0);
    }
  }

  /** After a change of voice or speed: carries on from the word being said, or from the start once it has ended. */
  function replay() {
    forgetFailure();

    if (preview?.kind !== PreviewKind.READY) {
      return;
    }

    const word = preview.words.findLast(candidate => candidate.seconds <= player.seconds);
    void playFrom(player.isEnded ? 0 : startCharacter + (word?.character ?? 0));
  }

  /** From the sample's start, which takes a new clip when this one holds only its end, as after a change of voice midway. */
  function rewind() {
    if (startCharacter === 0) {
      player.restart();
    } else {
      void playFrom(0);
    }
  }

  function pressPlay() {
    if (!hasClip) {
      playSample();
    } else if (player.isEnded) {
      rewind();
    } else {
      player.toggle();
    }
  }

  async function saveAndReplay(change: Parameters<SaveSetting>[0]) {
    await save(change);
    replay();
  }

  function speedLabel(rate: number) {
    if (rate === NORMAL_RATE) {
      return translate("jb_speed_normal");
    }

    return rate > 0 ? translate("jb_speed_faster", rate) : translate("jb_speed_slower", -rate);
  }

  function pickVoice(voice: VoiceName) {
    if (voice !== values.narrationVoice) {
      void saveAndReplay({
        key: CONFIG_KEYS.NARRATION_VOICE,
        value: voice
      });
    }
  }
</script>

{#snippet playback()}
  <Panel class="playback">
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
    <OutputField
      device={values.outputDevice}
      onpick={device => save({ key: CONFIG_KEYS.NARRATION_OUTPUT_DEVICE, value: device ?? "" })}
    />
    <Panel class="row">
      <Label class="name">{translate("jb_preview_text")}:</Label>
      <TextField
        style={`direction: ${directionOfText(sample)}`}
        class="field"
        label={translate("jb_preview_text")}
        onsubmit={playSample}
        bind:value={sample}
      />
      <!-- Until a clip is made from this text, rewind is grayed and play makes one -->
      <IconButton
        icon={IdeIcon.RESTART}
        isEnabled={hasClip}
        onclick={rewind}
        tooltip={translate(TOOLTIPS.FROM_START)}
      />
      <IconButton
        icon={player.isPlaying ? IdeIcon.PAUSE : IdeIcon.PLAY}
        label={translate(ACCESSIBLE_NAMES.PREVIEW)}
        onclick={pressPlay}
        tooltip={playTooltip}
      />
    </Panel>
    <SlidingNote text={failure} />
  </Panel>
{/snippet}

<SectionHeader>{translate("jb_narration")}</SectionHeader>
<Panel class="indented">
  <CheckBox
    isSelected={values.isNarrationEnabled}
    onchange={({ isSelected }) => save({ key: CONFIG_KEYS.NARRATION_ENABLED, value: isSelected })}
  >
    {translate("jb_offer_narration")}
  </CheckBox>
  <Panel class="indented">
    <CheckBox
      isEnabled={values.isNarrationEnabled}
      isSelected={values.isNarrationAutoPlay}
      onchange={({ isSelected }) => save({ key: CONFIG_KEYS.NARRATION_AUTO_PLAY, value: isSelected })}
    >
      {translate("jb_auto_play")}
    </CheckBox>
  </Panel>
  {#if catalog}
    <VoiceFields {catalog} {form} onpick={pickVoice} {providerIcons} reloadCatalog={reloadVoices} voice={values.narrationVoice}>
      {@render playback()}
    </VoiceFields>
  {:else}
    <Label class="help">{translate("jb_voices_loading")}</Label>
    {@render playback()}
  {/if}
</Panel>
