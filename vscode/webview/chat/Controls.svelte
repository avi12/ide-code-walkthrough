<script lang="ts">
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "@/vscode/webview/lib/host.ts";
  import type { NarrationPlayer } from "@/vscode/webview/lib/narration.svelte.ts";

  const { step, player, onplay }: {
     step: StepView;
     player: NarrationPlayer;
     onplay: () => void 
  } = $props();
</script>

<div class="controls">
  {#if step.isNarrationEnabled}
    <button
      class="icon skip" class:unloaded={!player.isLoaded} aria-label="Back a sentence"
      disabled={!player.isLoaded}
      onclick={() => player.skip(-1)}
      title="Back a sentence: restarts this one if it is well under way"
      type="button"
    >
      <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
        <path d="M2 1.5h1.5v9H2zM10.5 1.5v9L4.5 6z" fill="currentColor" />
      </svg>
    </button>
    <button class="icon skip" class:unloaded={!player.isLoaded} aria-label="Forward a sentence" disabled={!player.isLoaded} onclick={() => player.skip(1)} title="Forward a sentence" type="button">
      <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
        <path d="M8.5 1.5H10v9H8.5zM1.5 1.5v9L7.5 6z" fill="currentColor" />
      </svg>
    </button>
    <button
      class="icon"
      aria-label={player.isPlaying ? "Pause" : "Read this step aloud"}
      aria-pressed={player.isPlaying}
      onclick={onplay}
      title={player.isPlaying ? "Pause" : "Read this step aloud"}
      type="button"
    >
      <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
        {#if player.isPlaying}
          <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" />
        {:else}
          <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
        {/if}
      </svg>
    </button>
  {/if}
  <button class="icon" aria-label="Previous step" disabled={step.index <= 0} onclick={() => send({ type: "previous" })} title="Previous step" type="button">&#x2039;</button>
  <span class="position muted">{step.index + 1} of {step.count}</span>
  <button class="icon" aria-label="Next step" disabled={step.index >= step.count - 1} onclick={() => send({ type: "next" })} title="Next step" type="button">&#x203A;</button>
</div>

<style>
  .controls {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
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
