<script lang="ts">
  import { Label, Panel } from "intellij-svelte/components";
  import type { ChatView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { rewrittenSteps } from "@/jetbrains/src/view/memory/rewritten-steps.ts";
  import { splitStreaming, streamingNote } from "@ide-code-walkthrough/shared/page/text.ts";

  import Markdown from "@/jetbrains/entrypoints/shared/common/Markdown.svelte";
  import LingeringProgress from "@/jetbrains/entrypoints/shared/chat/LingeringProgress.svelte";

  // What is going on now: the answer being written
  const { view, send }: {
    view: ChatView;
    send: (message: WebviewMessage) => void;
  } = $props();

  const split = $derived(splitStreaming(view.streamingText));
  const isAnswering = $derived(view.isBusy && !rewrittenSteps(view));
</script>

<!-- Steps being rewritten show it themselves, where they are -->
<LingeringProgress isWorking={isAnswering} {send} {view} />
{#if isAnswering}
  <Panel class="block">
    {#if split.prose}
      <Markdown {send} source={split.prose} />
    {/if}
    {#if split.stepsSoFar !== undefined}
      <Label class="muted">{streamingNote(split.stepsSoFar)}</Label>
    {/if}
  </Panel>
{/if}

<style>
  .block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
  }

  .muted {
    color: var(--muted);
  }
</style>
