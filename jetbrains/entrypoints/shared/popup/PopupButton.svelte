<script lang="ts">
  import { onDestroy } from "svelte";
  import { Button, ComboBox, Panel, Popup, ScrollPane } from "intellij-svelte/components";
  import type { IconedProps } from "intellij-svelte/components";
  import type { Snippet } from "svelte";
  import { openPopups } from "@/jetbrains/src/view/memory/swap-memory.ts";

  // `name` is what a screen reader says, with the text on the button after it: "Agent and model: Opus"
  const { tooltip, name, label, icon, iconSrc, isEnabled = true, menu }: {
    tooltip: string;
    name: string;
    icon?: NonNullable<IconedProps["icon"]>;
    iconSrc?: string;
    label?: string;
    isEnabled?: boolean;
    menu: Snippet<[close: () => void]>;
  } = $props();

  let isOpen = $state(openPopups.take(name) ?? false);

  const accessibleName = $derived(label ? `${name}: ${label}` : name);

  function close() {
    isOpen = false;
  }

  onDestroy(() => {
    openPopups.keep({
      name,
      value: isOpen
    });
  });
</script>

<Popup class={{ narrowing: label }} bind:isOpen>
  {#snippet anchor()}
    <!-- A button that shows a choice is the IDE's drop-down, with this popup for its list -->
    {#if label}
      <ComboBox
        class="choice"
        hasOwnPopup
        isCutOffValueInTooltip
        {isEnabled}
        items={[{
          text: label,
          ...iconSrc ? { iconSrc } : {}
        }]}
        label={accessibleName}
        onopen={() => (isOpen = !isOpen)}
        {tooltip}
      />
    {:else}
      <Button
        class="trigger"
        label={accessibleName}
        onclick={() => (isOpen = !isOpen)}
        {tooltip}
        {...icon ? { icon } : {}}
        {...iconSrc ? { iconSrc } : {}}
      />
    {/if}
  {/snippet}
  <ScrollPane class="scroll" horizontalScrollBarPolicy="never">
    <Panel class="body">{@render menu(close)}</Panel>
  </ScrollPane>
</Popup>

<style>
  /* The popup's box around the drop-down has to give up the width too */
  .narrowing {
    width: 190px;
    min-width: 56px;
  }

  /* Gives up width before the row it is in gets cut off; its text is then shortened by the IDE */
  .choice {
    width: 100%;
    min-width: 0;
  }

  .trigger {
    padding: 4px 6px;
    border-radius: 4px;
    background-color: transparent;
    cursor: pointer;
  }

  .trigger:hover {
    background-color: var(--hover);
  }

  .scroll {
    width: 340px;
    max-height: 420px;
  }

  .body {
    display: flex;
    flex-direction: column;
    padding: 4px;
  }
</style>
