<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { ComboBox, Label, Panel } from "intellij-svelte/components";
  import { CONFIG_KEYS, MIC_MODES, micModeNames } from "#core";
  import type { FormValues, SaveSetting } from "#core";

  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // What the microphone button does
  const { values, save }: {
    values: FormValues;
    save: SaveSetting;
  } = $props();

  const micModeLabels = MIC_MODES.map(mode => micModeNames()[mode]);
</script>

<SectionHeader>{translate("jb_voice")}</SectionHeader>
<Panel class="indented">
  <Panel class="row">
    <Label class="name">{translate("jb_mic_button")}:</Label>
    <ComboBox
      class="field"
      isCutOffValueInTooltip
      items={micModeLabels}
      label={translate("jb_mic_button")}
      onchange={({ selectedIndex }) => save({ key: CONFIG_KEYS.MIC_MODE, value: MIC_MODES[selectedIndex] })}
      selectedIndex={MIC_MODES.indexOf(values.micMode)}
    />
  </Panel>
</Panel>
