<script lang="ts">
  import { themedIconUrl } from "@/jetbrains/src/view/art/icons.ts";
  import { ACTION_ICONS } from "@/jetbrains/src/view/art/themed-art.ts";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Panel, ProgressBar, Spinner } from "intellij-svelte/components";
  import type { ChatView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { rewrittenShare } from "@/jetbrains/src/view/memory/rewritten-steps.ts";
  import { splitProgress } from "@/shared/src/search-progress.ts";

  // What the agent is doing, with the way to stop it
  const { view, send, isDone }: {
    isDone: boolean;
    view: ChatView;
    send: (message: WebviewMessage) => void;
  } = $props();

  const progress = $derived(splitProgress(view.progress ?? "Working"));
  const share = $derived(rewrittenShare(view));
</script>

<Panel class="working">
  <Panel class="progress">
    {#if !isDone}
      <Spinner />
    {/if}
    <Panel class="fill">
      <Label class="words" live="polite">{progress.words}</Label>
      {#if progress.pattern !== undefined}
        <Label class="pattern" live="polite">{progress.pattern}</Label>
      {/if}
    </Panel>
    <Button iconSrc={themedIconUrl(ACTION_ICONS.CANCEL)} onclick={() => send({ type: WalkthroughMessage.CANCEL })}>
      {translate("busy_cancel")}
    </Button>
  </Panel>
  <ProgressBar
    isIndeterminate={!isDone && share === undefined}
    label={progress.words}
    value={isDone ? 1 : (share ?? 0)}
  />
</Panel>

<style>
  .working {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: stretch;
  }

  .progress {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .fill {
    display: flex;
    flex: 1;
    gap: 4px;
    align-items: center;
  }

  .words {
    color: var(--muted);
  }

  /* A search pattern reads as code: the editor's own font */
  .pattern {
    color: var(--muted);
    font-family: monospace;
  }
</style>
