<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { onMount } from "svelte";
  import { removePreview } from "vscode-svelte/page";
  import { onMessage, sendMessage } from "@/vscode/utils/page/host.ts";
  import StepCard from "@/vscode/webview/chat/step/StepCard.svelte";
  import { keptStep } from "@/vscode/webview/kept.ts";

  const kept = keptStep();

  // The card listens from its own mount, which comes first: only then can the step be asked for
  onMount(() => {
    const stopKeeping = onMessage(WalkthroughMessage.STEP, ({ data }) => {
      kept.view = data;
    });
    sendMessage(WalkthroughMessage.READY);
    return stopKeeping;
  });
</script>

<main>
  <StepCard
    onheight={(pixels: number) => sendMessage(WalkthroughMessage.CARD_HEIGHT, { pixels })}
    onshown={removePreview}
    shown={kept.view}
  />
</main>

<style>
  /* The editor's own background shows around the card */
  :global(html),
  :global(body) {
    background: transparent;
  }

  /* The inset is as many editor lines as the card asks for */
  main {
    /* Room for a dropdown's list of about a dozen rows, which cannot leave the inset */
    --step-card-min-height: 290px;

    /* The pickers are at the card's end, past which the editor shows no more of the inset */
    --vscode-svelte-select-list-area: block-end span-inline-start;
    --step-card-margin-block: 4px;
    --step-card-margin-inline: 0;
    --step-card-background: var(--vscode-editorWidget-background, var(--vscode-editor-background));

    display: flex;
    flex-direction: column;

    /* The margins are the card's, inside the inset, not collapsed out of it */
    overflow: hidden;
    max-width: 900px;
    height: 100vh;
  }
</style>
