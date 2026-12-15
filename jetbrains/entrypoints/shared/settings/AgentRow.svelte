<script lang="ts">
  import { Icon, Label, Panel } from "intellij-svelte/components";
  import type { Snippet } from "svelte";
  import type { AgentEntry } from "#core";

  // One agent: its logo, its name, its state in a word, and what sets it up, if anything
  const {
    entry,
    children
  }: {
    entry: AgentEntry;
    children?: Snippet;
  } = $props();
</script>

<Panel class={["agent-row", entry.isReady && "ready"]} tooltip={entry.note}>
  {#if entry.iconSrc === undefined}
    <Panel class="agent-logo"></Panel>
  {:else}
    <Icon class="agent-logo" src={entry.iconSrc} />
  {/if}
  <Label class="agent-name">{entry.name}</Label>
  <Label class="agent-status">{entry.status}</Label>
  {@render children?.()}
</Panel>
