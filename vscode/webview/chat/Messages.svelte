<script lang="ts">
  import type { ChatView } from "@ide-code-walkthrough/shared/protocol";
  import BusyPanel from "./BusyPanel.svelte";
  import TurnItem from "./TurnItem.svelte";
  import VoicePanel from "./VoicePanel.svelte";

  const { view }: { view: ChatView } = $props();
  const isEmpty = $derived(view.turns.length === 0 && !view.isBusy);
  const hasVoice = $derived(view.voice.state !== "IDLE" || view.voice.captions.length > 0);
</script>

<!-- column-reverse keeps the newest content in view as it streams in, with no scroll arithmetic -->
<main aria-live="polite">
  <div class="stack">
    {#if isEmpty}
      <div class="empty muted">
        Ask how something in this project works. The answer comes back as a walkthrough you can step through beside the
        code.
      </div>
    {/if}
    {#each view.turns as turn (turn.id)}
      <TurnItem cursor={view.cursor} {turn} />
    {/each}
    {#if view.isBusy}
      <BusyPanel progress={view.progress} streamingText={view.streamingText} />
    {/if}
    {#if hasVoice}
      <VoicePanel voice={view.voice} />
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

  .stack:has(.empty) {
    margin-block: auto;
  }

  .empty {
    margin: 24px 8px;
    text-align: center;
  }
</style>
