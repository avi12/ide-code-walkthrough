<script lang="ts">
  import { Button } from "intellij-svelte/components";
  import type { IconedProps } from "intellij-svelte/components";

  // `label` is what a screen reader says: the short name, where the tooltip is a sentence. The tooltip is the description
  const { icon, tooltip, label = tooltip, onclick, isEnabled = true }: {
    icon: NonNullable<IconedProps["icon"]>;
    tooltip: string;
    label?: string;
    onclick: () => void;
    isEnabled?: boolean;
  } = $props();
</script>

<Button class="icon" {icon} {isEnabled} {label} {onclick} {tooltip} />

<style>
  .icon {
    padding: 4px;
    border-radius: 4px;
    background-color: transparent;
    cursor: pointer;
  }

  .icon:hover {
    background-color: var(--hover);
  }
</style>
