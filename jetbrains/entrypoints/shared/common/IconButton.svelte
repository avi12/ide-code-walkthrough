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

<!-- A grayed button shows no hover and no hand, so it reads as off -->
<Button class={["icon", { live: isEnabled }]} {icon} {isEnabled} {label} {onclick} {tooltip} />

<style>
  .icon {
    flex-shrink: 0;
    padding: 4px;
    border-radius: 4px;
    background-color: transparent;
  }

  .live {
    cursor: pointer;
  }

  .live:hover {
    background-color: var(--hover);
  }
</style>
