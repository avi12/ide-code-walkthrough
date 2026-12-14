<script lang="ts">
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import Markdown from "@/vscode/components/Markdown.svelte";
  import { Button, ButtonAppearance, ProgressRing } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";
  import { splitStreaming, streamingNote } from "@ide-code-walkthrough/shared/page/text.ts";

  const { progress, streamingText }: {
    progress: string | null;
    streamingText: string 
  } = $props();
  const split = $derived(splitStreaming(streamingText));
</script>

<section class="busy">
  <div class="progress muted">
    <ProgressRing aria-hidden="true" label={translate("busy_working")} />
    <output>{progress ?? translate("busy_working")}</output>
    <div class="cancel">
      <Button appearance={ButtonAppearance.TRANSPARENT} onclick={() => sendMessage(WalkthroughMessage.CANCEL)}><ButtonIcon name="close" />{translate("busy_cancel")}</Button>
    </div>
  </div>
  {#if split.prose}
    <div class="stream" aria-live="off"><Markdown source={split.prose} /></div>
  {/if}
  {#if split.stepsSoFar !== undefined}
    <p class="note muted">{streamingNote(split.stepsSoFar)}</p>
  {/if}
</section>

<style>
  .busy {
    margin-bottom: 12px;
  }

  .progress {
    --vscode-svelte-progress-ring-size: 12px;
    --vscode-svelte-progress-ring-width: 2.667px;
    --vscode-svelte-progress-ring-radius: 6.667px;
    --vscode-svelte-progress-ring-track: var(--divider);
    --vscode-svelte-progress-ring-color: var(--accent);
    --vscode-svelte-progress-ring-dasharray: 25 75;
    --vscode-svelte-progress-ring-dashoffset: -62.5;
    --vscode-svelte-progress-ring-linecap: butt;
    --vscode-svelte-progress-ring-duration: 900ms;

    display: flex;
    gap: var(--gap);
    align-items: center;
  }

  /* A file path has no break points of its own, and must not push Cancel off the panel */
  .progress output {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .cancel {
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .stream {
    margin-top: 6px;
  }

  .note {
    margin-block: 6px 0;
  }
</style>
