<script lang="ts">
  import type { OutputDevice } from "@ide-code-walkthrough/shared";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { watchOutputDevices } from "@/jetbrains/src/audio/output-device.ts";
  import { OUTPUT_ICONS } from "@ide-code-walkthrough/shared/page/output-icons.ts";
  import { outputChoices } from "@ide-code-walkthrough/shared/settings";
  import { ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
  import { themedIconFile } from "@/jetbrains/src/view/art/themed-art.ts";
  import { ComboBox, Label, Panel } from "intellij-svelte/components";
  import { runtime } from "intellij-svelte/web-apis";

  // What everything read aloud is heard on: the system's default, or one device whatever the default is
  const { device: saved, onpick }: {
    device: OutputDevice | undefined;
    onpick: (device: OutputDevice | undefined) => void;
  } = $props();

  let connected = $state.raw<readonly OutputDevice[]>();
  $effect(() => watchOutputDevices(devices => (connected = devices)));

  const choices = $derived(
    outputChoices({
      devices: connected,
      chosen: saved
    })
  );
</script>

<Panel class="row">
  <Label class="name">{translate("audio_output")}:</Label>
  <ComboBox
    class="field"
    isCutOffValueInTooltip
    items={choices.map(({ label, kind }) => ({
      text: label,
      iconSrc: runtime.getURL(`${ICON_FOLDER}/${themedIconFile(OUTPUT_ICONS[kind])}`)
    }))}
    label={translate("audio_output")}
    onchange={({ selectedIndex }) => onpick(choices[selectedIndex]?.device)}
    selectedIndex={choices.findIndex(({ device }) => device === saved)}
  />
</Panel>
