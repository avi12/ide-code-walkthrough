<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { CheckBox, Panel } from "intellij-svelte/components";
  import { CONFIG_KEYS, MicMode } from "@ide-code-walkthrough/shared/settings";
  import type { FormValues, SaveSetting } from "@/jetbrains/src/settings/settings-form.ts";

  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // What the microphone button does
  const { values, save }: {
    values: FormValues;
    save: SaveSetting;
  } = $props();
</script>

<SectionHeader>{translate("jb_voice_typing")}</SectionHeader>
<Panel class="indented">
  <CheckBox
    isSelected={values.micMode === MicMode.VOICE_TYPING}
    onchange={({ isSelected }) =>
      save({ key: CONFIG_KEYS.MIC_MODE, value: isSelected ? MicMode.VOICE_TYPING : MicMode.OFF })}
  >
    {translate("jb_mic_button")}
  </CheckBox>
</Panel>
