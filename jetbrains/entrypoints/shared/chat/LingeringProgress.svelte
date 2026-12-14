<script lang="ts">
  import { Panel, Reveal } from "intellij-svelte/components";
  import type { ChatView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";

  import Progress from "@/jetbrains/entrypoints/shared/chat/Progress.svelte";

  // The progress block slides in with the work, and outlives it to fill its bar and slide away
  const { isWorking, view, send }: {
    isWorking: boolean;
    view: ChatView;
    send: (message: WebviewMessage) => void;
  } = $props();

  // The last words of the work stay while it closes
  let kept: ChatView | undefined;
  const lastWork = $derived.by(() => {
    if (isWorking) {
      kept = view;
    }

    return kept;
  });
</script>

<Reveal class={["slot", { closed: !isWorking }]} isOpen={isWorking}>
  <Panel class="room">
    {#if lastWork}
      <Progress isDone={!isWorking} {send} view={lastWork} />
    {/if}
  </Panel>
</Reveal>

<style>
  .slot {
    transition: height 250ms ease-out;
  }

  /* The full bar is seen for a moment before the room closes */
  .slot.closed {
    transition: height 250ms ease-in 300ms;
  }

  .room {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding-bottom: 6px;
  }

  @media (prefers-reduced-motion: reduce) {
    .slot,
    .slot.closed {
      transition: none;
    }
  }
</style>
