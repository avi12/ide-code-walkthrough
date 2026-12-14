<script lang="ts">
  import { stepPosition } from "@ide-code-walkthrough/shared/chat";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { ChatView, StepCursor } from "@ide-code-walkthrough/shared/protocol";
  import { IconButton, tooltip } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  const { view, cursor }: {
    view: ChatView;
    cursor: StepCursor;
  } = $props();

  const position = $derived(
    stepPosition({
      index: cursor.stepIndex,
      count: view.stepCount,
      title: view.currentStepTitle
    })
  );
</script>

<nav>
  <IconButton
    {@attach tooltip(translate("tooltip_previous_step"))}
    disabled={cursor.stepIndex <= 0}
    label={translate("tooltip_previous_step")}
    onclick={() => sendMessage(WalkthroughMessage.PREVIOUS)}
  >
    <svg aria-hidden="true" fill="none" height="12" stroke="currentColor" viewBox="0 0 12 12" width="12">
      <path d="M7.5 2.5 4 6l3.5 3.5" />
    </svg>
  </IconButton>
  <output>{position}</output>
  <IconButton
    {@attach tooltip(translate("tooltip_next_step"))}
    disabled={cursor.stepIndex >= view.stepCount - 1}
    label={translate("tooltip_next_step")}
    onclick={() => sendMessage(WalkthroughMessage.NEXT)}
  >
    <svg aria-hidden="true" fill="none" height="12" stroke="currentColor" viewBox="0 0 12 12" width="12">
      <path d="M4.5 2.5 8 6 4.5 9.5" />
    </svg>
  </IconButton>
</nav>

<style>
  nav {
    --icon-button-border: transparent;

    display: flex;
    flex: none;
    gap: 6px;
    align-items: center;
    padding-block: 4px;
    padding-inline: 8px;
    border-block-start: 1px solid var(--divider);
  }

  output {
    flex: 1;
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
