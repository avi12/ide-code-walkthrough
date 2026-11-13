<script lang="ts">
  import type { StepCursor, TurnId, WalkthroughView } from "@ide-code-walkthrough/shared/protocol";
  import AreaChip from "@/vscode/webview/lib/AreaChip.svelte";
  import Markdown from "@/vscode/webview/lib/Markdown.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";

  const {
    turnId,
    walkthrough,
    cursor
  }: {
    turnId: TurnId;
    walkthrough: WalkthroughView;
    cursor: StepCursor | null 
  } = $props();

  function isCurrent(index: number) {
    return cursor?.turn === turnId && cursor.stepIndex === index;
  }
  // A chip heads each run of steps in the same area
  function startsRun(index: number) {
    return walkthrough.steps[index]?.area?.label !== walkthrough.steps[index - 1]?.area?.label;
  }
</script>

<div class="walkthrough">
  <h3>{walkthrough.title}</h3>
  <Markdown source={walkthrough.summary} />
  <ol class="steps">
    {#each walkthrough.steps as step, index (index)}
      {#if step.area && startsRun(index)}
        <li class="area-heading" role="presentation"><AreaChip area={step.area} /></li>
      {/if}
      <li>
        <button
          aria-current={isCurrent(index) ? "step" : undefined}
          onclick={() => send({ type: "goTo", turn: turnId, stepIndex: index })}
          type="button"
        >
          <span>{index + 1}. {step.title}</span>
          <span class="location mono muted">{step.location}</span>
        </button>
      </li>
    {/each}
  </ol>
</div>

<style>
  h3 {
    margin: 0 0 4px;
    font-weight: 600;
    font-size: 1.05em;
  }

  .steps {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }

  .area-heading {
    margin: 8px 0 2px;
  }

  button {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    width: 100%;
    min-height: 0;
    padding: 4px 8px;
    border: 0;
    border-left: 3px solid transparent;
    border-radius: 0;
    text-align: left;
  }

  button[aria-current="step"] {
    border-left-color: var(--accent);
    background: var(--selected-bg);
    color: var(--selected-fg);
    outline: 1px solid var(--selected-outline);
    outline-offset: -1px;
  }

  button[aria-current="step"] .location {
    color: inherit;
  }

  .location {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
  }
</style>
