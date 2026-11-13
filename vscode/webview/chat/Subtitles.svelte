<script lang="ts">
  import type { SubtitleSpan } from "@ide-code-walkthrough/shared/protocol";

  const { spans, currentWord }: {
     spans: readonly SubtitleSpan[];
     currentWord: number 
  } = $props();
</script>

<!-- The spoken word is highlighted as the audio plays, the words before it dim -->
<div class="subtitles" aria-label="Narration">
  {#each spans as span, index (index)}
    {#if span.word < 0}
      {span.text}
    {:else}
      <span class="word" class:current={span.word === currentWord} class:spoken={span.word < currentWord}>{span.text}</span>
    {/if}
  {/each}
</div>

<style>
  .subtitles {
    margin-bottom: 8px;
    padding: 6px 8px;
    border-radius: var(--radius);
    background: var(--vscode-editor-background);
    line-height: 1.6;
  }

  .word {
    border-radius: 2px;
    transition: background-color var(--motion);
  }

  .spoken {
    color: var(--muted);
  }

  .current {
    background: var(--vscode-editor-findMatchHighlightBackground, var(--selected-bg));
    color: var(--fg);
    outline: 1px solid var(--vscode-editor-findMatchHighlightBorder, transparent);
  }
</style>
