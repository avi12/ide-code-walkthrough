<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import Markdown from "@/vscode/components/Markdown.svelte";

  const { step }: { step: StepView } = $props();
</script>

{#if step.thread.length > 0}
  <ol aria-label={translate("thread_label")}>
    {#each step.thread as message, index (index)}
      <li data-role={message.role}><Markdown source={message.text} /></li>
    {/each}
  </ol>
{/if}
{#if step.progress}
  <output class="progress muted">{step.progress}</output>
{/if}

<style>
  .progress {
    display: block;
    overflow-wrap: anywhere;
  }

  ol {
    display: grid;
    gap: 6px;
    margin-block: 8px 0;
    margin-inline: 0;
    padding-block: 8px 0;
    padding-inline: 0;
    border-top: 1px solid var(--divider);
    list-style: none;
  }

  [data-role="user"] {
    justify-self: end;
    padding-block: 2px;
    padding-inline: 8px;
    border-radius: var(--radius);
    background: var(--selected-bg);
    color: var(--selected-fg);
  }
</style>
