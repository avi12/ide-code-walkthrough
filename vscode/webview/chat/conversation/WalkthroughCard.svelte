<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { Checkbox, tooltip } from "vscode-svelte/components";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { AUTO_REGENERATE_LABEL } from "@ide-code-walkthrough/shared/chat";
  import type { StaleFromView, StepCursor, TurnId, WalkthroughView } from "@ide-code-walkthrough/shared/protocol";
  import AreaChip from "@/vscode/components/AreaChip.svelte";
  import Markdown from "@/vscode/components/Markdown.svelte";
  import ReloadButton from "@/vscode/components/ReloadButton.svelte";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  const {
    turnId,
    walkthrough,
    cursor,
    staleFrom,
    isAutoRegenerate
  }: {
    turnId: TurnId;
    walkthrough: WalkthroughView;
    cursor: StepCursor | null;
    staleFrom: StaleFromView | undefined;
    isAutoRegenerate: boolean
  } = $props();

  function isCurrent(index: number) {
    return cursor?.turn === turnId && cursor.stepIndex === index;
  }

  // Steps in a row that share an area are shown as one group
  const runs = $derived.by(() => {
    const found: {
      area: WalkthroughView["steps"][number]["area"];
      start: number;
      end: number;
    }[] = [];
    for (const [index, { area }] of walkthrough.steps.entries()) {
      const last = found.at(-1);
      if (last && last.area?.label === area?.label) {
        last.end = index + 1;
        continue;
      }

      found.push({
        area,
        start: index,
        end: index + 1
      });
    }

    return found;
  });
</script>

<section class="walkthrough">
  <h3>{walkthrough.title}</h3>
  <Markdown source={walkthrough.summary} />
  <Checkbox
    role="switch"
    bind:checked={
      () => isAutoRegenerate,
      isOn => sendMessage(WalkthroughMessage.SET_AUTO_REGENERATE, { isOn })
    }
  >
    {translate(AUTO_REGENERATE_LABEL)}
  </Checkbox>
  <ol class="runs">
    {#each runs as { area, start, end } (start)}
      <li>
        {#if area}
          <AreaChip {area}>{@render steps(start, end)}</AreaChip>
        {:else}
          {@render steps(start, end)}
        {/if}
      </li>
    {/each}
  </ol>
</section>

{#snippet steps(start: number, end: number)}
  <ol start={start + 1}>
    {#each walkthrough.steps.slice(start, end) as step, offset (start + offset)}
      {const index = $derived(start + offset)}
      <li class="row">
        <button
          class="step"
          {@attach tooltip(`${step.title} (${step.location})`)}
          aria-current={isCurrent(index) ? "step" : undefined}
          onclick={() => sendMessage(WalkthroughMessage.GO_TO, { turn: turnId, stepIndex: index })}
          type="button"
        >
          <span class="line">{index + 1}. {step.title}</span>
          <span class="line location muted">{step.location}</span>
        </button>
        {#if staleFrom?.turn === turnId && staleFrom.step === index}
          <ReloadButton {staleFrom} />
        {/if}
      </li>
    {/each}
  </ol>
{/snippet}

<style>
  .walkthrough {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;

    &:not(:first-child) {
      margin-block-start: 20px;
    }
  }

  h3 {
    margin: 0;
    font-weight: 600;
    font-size: 1.2em;
    line-height: 1.3;
  }

  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .runs {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }

  .row {
    display: flex;
    gap: var(--gap);
    align-items: center;
  }

  /* A row of a VS Code list: no frame, the theme's hover and selection colours */
  .location {
    font-size: 0.85em;
  }

  .step {
    display: grid;
    flex: 1;
    grid-template-columns: minmax(0, 1fr);
    gap: 2px;
    justify-items: start;
    min-width: 0;
    padding-block: 4px;
    padding-inline: 8px;
    border: 0;
    border-radius: 6px;
    text-align: start;

    &:hover {
      background: var(--hover-bg);
    }

    &[aria-current="step"] {
      background: var(--selected-bg);
      color: var(--selected-fg);
      outline: 1px solid var(--selected-outline);
      outline-offset: -1px;

      .location {
        color: inherit;
      }
    }
  }

  /* One line each; the tooltip has both in full */
  .line {
    overflow: hidden;
    max-width: 100%;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
