<script lang="ts">
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "@/vscode/webview/lib/host.ts";
  import type { NarrationPlayer } from "@/vscode/webview/lib/narration.svelte.ts";

  const { step, player, onplay }: { step: StepView; player: NarrationPlayer; onplay: () => void } = $props();
</script>

<div class="controls">
  {#if step.isNarrationEnabled}
      <button
        class="icon skip" class:unloaded={!player.isLoaded} disabled={!player.isLoaded}
        type="button"
        title="Back a sentence: restarts this one if it is well under way"
        aria-label="Back a sentence"
        onclick={() => player.skip(-1)}
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 1.5h1.5v9H2zM10.5 1.5v9L4.5 6z" fill="currentColor" />
        </svg>
      </button>
      <button class="icon skip" class:unloaded={!player.isLoaded} disabled={!player.isLoaded} type="button" title="Forward a sentence" aria-label="Forward a sentence" onclick={() => player.skip(1)}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M8.5 1.5H10v9H8.5zM1.5 1.5v9L7.5 6z" fill="currentColor" />
        </svg>
      </button>
    <button
      class="icon"
      type="button"
      title={player.isPlaying ? "Pause" : "Read this step aloud"}
      aria-label={player.isPlaying ? "Pause" : "Read this step aloud"}
      aria-pressed={player.isPlaying}
      onclick={onplay}
    >
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        {#if player.isPlaying}
          <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" />
        {:else}
          <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
        {/if}
      </svg>
    </button>
  {/if}
  <button class="icon" type="button" title="Previous step" aria-label="Previous step" disabled={step.index <= 0} onclick={() => send({ type: "previous" })}>&#x2039;</button>
  <span class="position muted">{step.index + 1} of {step.count}</span>
  <button class="icon" type="button" title="Next step" aria-label="Next step" disabled={step.index >= step.count - 1} onclick={() => send({ type: "next" })}>&#x203A;</button>
</div>

<style>
  .controls {
    display: flex;
    flex: none;
    align-items: center;
    gap: 4px;
  }

  /* Always in the row, only unseen until a clip is loaded, so loading one does not push the play button aside */
  .skip.unloaded {
    visibility: hidden;
  }

  .position {
    min-width: 4em;
    text-align: center;
    white-space: nowrap;
  }
</style>
