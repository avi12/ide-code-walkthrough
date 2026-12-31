<script lang="ts">
  import { onDestroy } from "svelte";
  import { directionOfText, translate } from "@ide-code-walkthrough/shared/i18n";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";
  import { MAX_RATE_PERCENT, MIN_RATE_PERCENT, NORMAL_RATE, voiceProvider } from "@ide-code-walkthrough/shared";
  import type { OutputDevice, VoiceCatalog, VoiceName, VoiceProvider } from "@ide-code-walkthrough/shared";
  import { CONFIG_KEYS } from "@ide-code-walkthrough/shared/settings";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { CheckBox, Label, Panel, Slider, TextField } from "intellij-svelte/components";
  import { VoiceSample } from "@/jetbrains/src/audio/voice-sample.svelte.ts";
  import type { FormValues, ProviderIcons, SaveSetting, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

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

  const sample = new VoiceSample(text => form.preview(text));
  onDestroy(() => sample.drop());
  const playTooltip = $derived.by(() => {
    if (!sample.isReady) {
      return translate("jb_play_preview");
    }

    return translate(sample.isPlaying ? TOOLTIPS.PAUSE : TOOLTIPS.PLAY);
  });

  /** The clip of a company whose account changed was made for the one before, which may have another voice. */
  async function reloadVoices(company: VoiceProvider) {
    await reloadCatalog();
    const isInUse = voiceProvider(values.narrationVoice) === company;
    // What went wrong may have been about the sign-in it was tried with
    const isOutdated = isInUse || sample.failure !== undefined;
    if (isOutdated) {
      sample.drop();
    }
  }

  async function pickRate(rate: number) {
    await save({
      key: CONFIG_KEYS.NARRATION_RATE,
      value: rate
    });
    sample.replay();
  }

  async function pickOutput(device: OutputDevice | undefined) {
    await save({
      key: CONFIG_KEYS.NARRATION_OUTPUT_DEVICE,
      value: device ?? ""
    });
    sample.playOnDevice();
  }

  function speedLabel(rate: number) {
    if (rate === NORMAL_RATE) {
      return translate("jb_speed_normal");
    }

    return rate > 0 ? translate("jb_speed_faster", rate) : translate("jb_speed_slower", -rate);
  }

  function saveVoice(voice: VoiceName) {
    return save({
      key: CONFIG_KEYS.NARRATION_VOICE,
      value: voice
    });
  }

  async function pickVoice(voice: VoiceName) {
    if (voice !== values.narrationVoice) {
      await saveVoice(voice);
      sample.replay();
    }
  }

  /** Another company's voice is heard only once it is asked for. */
  function pickCompany(voice: VoiceName | undefined) {
    sample.drop();

    if (voice !== undefined) {
      void saveVoice(voice);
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
        oninput={({ value }) => pickRate(value)}
        step={RATE_STEP_PERCENT}
        value={values.narrationRate}
      />
      <Label class="help">{speedLabel(values.narrationRate)}</Label>
    </Panel>
    <OutputField device={values.outputDevice} onpick={pickOutput} />
    <Panel class="row">
      <Label class="name">{translate("jb_preview_text")}:</Label>
      <TextField
        style={`direction: ${directionOfText(sample.text)}`}
        class="field"
        label={translate("jb_preview_text")}
        onsubmit={() => sample.play()}
        bind:value={sample.text}
      />
      <!-- Until a clip is made from this text, rewind is grayed and play makes one -->
      <IconButton
        icon={IdeIcon.RESTART}
        isEnabled={sample.isReady}
        onclick={() => sample.rewind()}
        tooltip={translate(TOOLTIPS.FROM_START)}
      />
      <IconButton
        icon={sample.isPlaying ? IdeIcon.PAUSE : IdeIcon.PLAY}
        label={translate(ACCESSIBLE_NAMES.PREVIEW)}
        onclick={() => sample.press()}
        tooltip={playTooltip}
      />
    </Panel>
    <SlidingNote text={sample.failure} />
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
    <VoiceFields
      {catalog}
      {form}
      onpick={pickVoice}
      onpickcompany={pickCompany}
      {providerIcons}
      reloadCatalog={reloadVoices}
      voice={values.narrationVoice}
    >
      {@render playback()}
    </VoiceFields>
  {:else}
    <Label class="help">{translate("jb_voices_loading")}</Label>
    {@render playback()}
  {/if}
</Panel>
