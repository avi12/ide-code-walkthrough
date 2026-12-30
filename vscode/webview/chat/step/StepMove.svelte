<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { IconButton, tooltip } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  // The button to the step before or after; a parent may draw its arrow heavier with the `--step-arrow-*` properties
  const { isNext = false, disabled }: {
    isNext?: boolean;
    disabled: boolean;
  } = $props();
  const label = $derived(translate(isNext ? "tooltip_next_step" : "tooltip_previous_step"));
</script>

<IconButton
  {@attach tooltip(label)}
  {disabled}
  {label}
  onclick={() => sendMessage(isNext ? WalkthroughMessage.NEXT : WalkthroughMessage.PREVIOUS)}
>
  <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
    <path d={isNext ? "M4.5 2.5 8 6 4.5 9.5" : "M7.5 2.5 4 6l3.5 3.5"} />
  </svg>
</IconButton>

<style>
  path {
    fill: none;
    stroke: currentColor;
    stroke-linecap: var(--step-arrow-cap, butt);
    stroke-width: var(--step-arrow-width, 1);
  }
</style>
