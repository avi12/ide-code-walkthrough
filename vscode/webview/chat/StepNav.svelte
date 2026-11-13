<script lang="ts">
  import type { ChatView, StepCursor } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "@/vscode/webview/lib/host.ts";

  const { view, cursor }: {
     view: ChatView;
     cursor: StepCursor 
  } = $props();
  const position = $derived(
    `Step ${cursor.stepIndex + 1} of ${view.stepCount}` + (view.currentStepTitle ? ` · ${view.currentStepTitle}` : "")
  );
</script>

<nav aria-label="Walkthrough steps">
  <button class="icon" disabled={cursor.stepIndex <= 0} onclick={() => send({ type: "previous" })} title="Previous step" type="button">&#x2039;</button>
  <span class="position">{position}</span>
  <button class="icon" disabled={cursor.stepIndex >= view.stepCount - 1} onclick={() => send({ type: "next" })} title="Next step" type="button">&#x203A;</button>
</nav>

<style>
  nav {
    display: flex;
    gap: var(--gap);
    align-items: center;
    padding: 6px 10px;
    border-top: 1px solid var(--divider);
  }

  .position {
    flex: 1;
    overflow: hidden;
    min-width: 0;
    text-align: center;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
