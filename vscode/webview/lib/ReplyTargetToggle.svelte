<script lang="ts">
  import { REPLY_TARGETS, type ReplyTarget } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "./host.ts";

  const { current }: { current: ReplyTarget } = $props();

  const TITLES: Readonly<Record<ReplyTarget, string>> = {
    CHAT: "Ask the plugin's agent",
    PADE: "Send to the PADE session this IDE was opened from"
  };
  const LABELS: Readonly<Record<ReplyTarget, string>> = {
     CHAT: "Chat",
     PADE: "PADE" 
  };
</script>

<div class="segmented" aria-label="Send to" role="group">
  {#each REPLY_TARGETS as target (target)}
    <button
      aria-pressed={target === current}
      onclick={() => send({ type: "setTarget", target })}
      title={TITLES[target]}
      type="button">{LABELS[target]}</button
    >
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    overflow: hidden;
    border: 1px solid var(--input-border);
    border-radius: var(--radius);
  }

  button {
    /* The frame adds 2px, so the segmented control matches a plain button */
    min-height: calc(var(--control-height) - 2px);
    padding: 0 8px;
    border: 0;
    border-radius: 0;
    font-size: 0.92em;
  }

  button[aria-pressed="true"] {
    background: var(--selected-bg);
    color: var(--selected-fg);
    outline: 1px solid var(--selected-outline);
    outline-offset: -1px;
  }
</style>
