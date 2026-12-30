<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { Icon, Label, Link, Panel } from "intellij-svelte/components";
  import { open } from "intellij-svelte/web-apis";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { Snippet } from "svelte";
  import type { AgentEntry } from "@/jetbrains/src/settings/settings-form.ts";

  // One agent: its logo, its name, its state in a word, and what sets it up, if anything
  const {
    entry,
    isShown,
    children
  }: {
    entry: AgentEntry;
    /** False folds the row away, as a search that no longer matches it does. */
    isShown: boolean;
    children: Snippet;
  } = $props();
</script>

<Panel class={["agent-row", entry.isReady && "ready", !isShown && "folded"]} tooltip={entry.note}>
  {#if entry.iconSrc === undefined}
    <Panel class="agent-logo"></Panel>
  {:else}
    <Icon class="agent-logo" src={entry.iconSrc} />
  {/if}
  <Label class="agent-name">{entry.name}</Label>
  <Label class="agent-status">{entry.status}</Label>
  {#if entry.landingUrl !== undefined}
    <Link icon={IdeIcon.EXTERNAL} onclick={() => open(entry.landingUrl ?? "")} tooltip={entry.landingUrl}>{translate("agent_website")}</Link>
  {/if}
  {@render children()}
</Panel>
