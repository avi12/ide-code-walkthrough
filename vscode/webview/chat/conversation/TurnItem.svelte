<script lang="ts">
  import { Role } from "@ide-code-walkthrough/shared/protocol";
  import type { StaleFromView, StepCursor, TurnView } from "@ide-code-walkthrough/shared/protocol";
  import Markdown from "@/vscode/components/Markdown.svelte";
  import { HAS_VS_CODE } from "@/vscode/utils/page/host.ts";
  import AnswerListen from "@/vscode/webview/chat/conversation/AnswerListen.svelte";
  import WalkthroughCard from "@/vscode/webview/chat/conversation/WalkthroughCard.svelte";

  const { turn, cursor, staleFrom, isAutoRegenerate }: {
    turn: TurnView;
    cursor: StepCursor | null;
    staleFrom: StaleFromView | undefined;
    isAutoRegenerate: boolean
  } = $props();
</script>

{#if turn.role === Role.USER}
  <article class="turn user">{turn.text}</article>
{:else}
  <article class="turn">
    {#if turn.text}
      <Markdown source={turn.text} />
      <!-- VS Code reads aloud from the step's card alone -->
      {#if !HAS_VS_CODE && !turn.walkthrough}
        <AnswerListen turn={turn.id} />
      {/if}
    {/if}
    {#if turn.walkthrough}
      <WalkthroughCard {cursor} {isAutoRegenerate} {staleFrom} turnId={turn.id} walkthrough={turn.walkthrough} />
    {/if}
  </article>
{/if}

<style>
  .turn {
    margin-block: 0 12px;
  }

  .user {
    margin-inline-start: 24px;
    padding: 6px 10px;
    border-radius: var(--radius);
    background: var(--selected-bg);
    color: var(--selected-fg);
    outline: 1px solid var(--selected-outline);
    white-space: pre-wrap;
  }
</style>
