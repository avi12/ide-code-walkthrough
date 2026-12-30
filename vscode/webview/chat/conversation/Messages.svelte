<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { ChatView } from "@ide-code-walkthrough/shared/protocol";
  import BusyPanel from "@/vscode/webview/chat/conversation/BusyPanel.svelte";
  import TurnItem from "@/vscode/webview/chat/conversation/TurnItem.svelte";
  import { keptScroll } from "@/vscode/webview/kept.ts";
  import { ACCESSIBLE_NAMES, EMPTY_CHAT_TEXT } from "@ide-code-walkthrough/shared/chat";

  const { view }: { view: ChatView } = $props();
  const isEmpty = $derived(view.turns.length === 0 && !view.isBusy);
</script>

<!-- column-reverse keeps the newest content in view as it streams in, with no scroll arithmetic -->
<main {@attach keptScroll("messages")}>
  <!-- A log is said as messages are added; the answer streaming in is not said word by word, only the status above it -->
  <div class="stack" aria-label={translate(ACCESSIBLE_NAMES.MESSAGES)} aria-relevant="additions" role="log">
    {#if isEmpty}
      <p class="empty muted">{translate(EMPTY_CHAT_TEXT)}</p>
    {/if}
    {#each view.turns as turn (turn.id)}
      <TurnItem cursor={view.cursor} isAutoRegenerate={view.isAutoRegenerate} staleFrom={view.staleFrom} {turn} />
    {/each}
    {#if view.isBusy}
      <BusyPanel progress={view.progress} streamingText={view.streamingText} />
    {/if}
  </div>
</main>

<style>
  main {
    display: flex;
    flex: 1;
    flex-direction: column-reverse;
    overflow-y: auto;
    min-height: 0;
    padding: 10px;
  }

  /* A short chat starts at the top; an overflowing one has no free space, so it stays on its newest content and
     scrolls. `justify-content: safe flex-end` cannot do this: its fallback is `start`, which hides the overflow */
  .stack {
    margin-block-end: auto;
  }

  .empty {
    margin: 24px 8px;
    text-align: center;
  }
</style>
