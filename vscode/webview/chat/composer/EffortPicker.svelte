<script lang="ts">
  import { ChoiceScope, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { EffortView } from "@ide-code-walkthrough/shared/protocol";
  import { Select, tooltip } from "vscode-svelte/components";
  import type { Option } from "vscode-svelte/components";
  import EffortIcon from "@/vscode/components/EffortIcon.svelte";
  import { sendMessage } from "@/vscode/utils/page/host.ts";
  import { effortMenuLevels } from "@ide-code-walkthrough/shared/chat";

  const { effort, scope = ChoiceScope.CHAT }: {
    effort: EffortView;
    scope?: ChoiceScope;
  } = $props();
  const levels = $derived(effortMenuLevels(effort));
  const options = $derived(
    levels.map(level => ({
      value: level.id,
      label: level.label
    }))
  );

  function choose(id: string) {
    const level = levels.find(candidate => candidate.id === id);
    if (level) {
      sendMessage(WalkthroughMessage.SET_EFFORT, {
        effort: level.id,
        scope
      });
    }
  }
</script>

<Select
  {@attach tooltip({
    text: translate("tooltip_effort"),
    fullText: levels.find(level => level.id === effort.current)?.label ?? ""
  })}
  hideLabel
  label={translate("picker_effort")}
  onchange={(event: Event & { currentTarget: HTMLSelectElement }) => choose(event.currentTarget.value)}
  {options}
  value={effort.current}
>
  {#snippet icon({ value }: Option)}
    <EffortIcon id={value} />
  {/snippet}
</Select>
