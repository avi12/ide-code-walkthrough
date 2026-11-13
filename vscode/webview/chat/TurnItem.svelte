<script lang="ts">
  import type { StepCursor, TurnView } from "@ide-code-walkthrough/shared/protocol";
  import Markdown from "@/vscode/webview/lib/Markdown.svelte";
  import WalkthroughCard from "./WalkthroughCard.svelte";

  const { turn, cursor }: {
     turn: TurnView;
     cursor: StepCursor | null 
  } = $props();
</script>

{#if turn.role === "user"}
  <section class="turn user">{turn.text}</section>
{:else}
  <section class="turn">
    {#if turn.text}
      <Markdown source={turn.text} />
    {/if}
    {#if turn.walkthrough}
      <WalkthroughCard {cursor} turnId={turn.id} walkthrough={turn.walkthrough} />
    {/if}
  </section>
{/if}

<style>
  .turn {
    margin-bottom: 12px;
  }

  .user {
    margin-left: 24px;
    padding: 6px 10px;
    border-radius: var(--radius);
    background: var(--selected-bg);
    color: var(--selected-fg);
    outline: 1px solid var(--selected-outline);
    white-space: pre-wrap;
  }
</style>
