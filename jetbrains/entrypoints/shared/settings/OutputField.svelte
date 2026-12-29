<script lang="ts">
  import { OutputKind, outputKind } from "@ide-code-walkthrough/shared";
  import type { OutputDevice } from "@ide-code-walkthrough/shared";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { watchOutputDevices } from "@/jetbrains/src/audio/output-device.ts";
  import { ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
  import { OUTPUT_ICONS } from "@/jetbrains/src/view/art/themed-art.ts";
  import { ComboBox, Label, Panel } from "intellij-svelte/components";
  import { runtime } from "intellij-svelte/web-apis";

  // What everything read aloud is heard on: the system's default, or one device whatever the default is
  const { device: saved, onpick }: {
    device: OutputDevice | undefined;
    onpick: (device: OutputDevice | undefined) => void;
  } = $props();

  let connected = $state.raw<readonly OutputDevice[]>();
  $effect(() => watchOutputDevices(devices => (connected = devices)));

  const choices = $derived.by(() => {
    const devices = connected ?? [];
    const isListed = saved === undefined || devices.includes(saved);
    return [undefined, ...devices, ...(isListed ? [] : [saved])];
  });

  function itemOf(device: OutputDevice | undefined) {
    const isMissing = device !== undefined && connected?.includes(device) === false;
    const kind = device === undefined ? OutputKind.SPEAKERS : outputKind(device);
    return {
      text: isMissing ? translate("audio_output_missing", device) : device ?? translate("audio_output_default"),
      iconSrc: runtime.getURL(`${ICON_FOLDER}/${OUTPUT_ICONS[kind].file}`)
    };
  }
</script>

<Panel class="row">
  <Label class="name">{translate("audio_output")}:</Label>
  <ComboBox
    class="field"
    isCutOffValueInTooltip
    items={choices.map(itemOf)}
    label={translate("audio_output")}
    onchange={({ selectedIndex }) => onpick(choices[selectedIndex])}
    selectedIndex={choices.indexOf(saved)}
  />
</Panel>
