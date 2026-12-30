<script lang="ts">
  import { stepPosition } from "@ide-code-walkthrough/shared/chat";
  import type { ChatView, StepCursor } from "@ide-code-walkthrough/shared/protocol";
  import StepMove from "@/vscode/webview/chat/step/StepMove.svelte";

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
  <StepMove disabled={cursor.stepIndex <= 0} />
  <output>{position}</output>
  <StepMove disabled={cursor.stepIndex >= view.stepCount - 1} isNext />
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
