<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, HtmlPane, Label, Panel, Switch } from "intellij-svelte/components";
  import type { ChatView, TurnView, WalkthroughView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { areaColor } from "@/jetbrains/src/view/art/area-color.ts";
  import { themeColors } from "@/jetbrains/src/view/art/theme-colors.svelte.ts";
  import { titleHtml } from "@/jetbrains/src/view/html.ts";
  import { rewrittenSteps } from "@/jetbrains/src/view/memory/rewritten-steps.ts";
  import { ACCESSIBLE_NAMES, AUTO_REGENERATE_LABEL } from "@ide-code-walkthrough/shared/chat";

  import Markdown from "@/jetbrains/entrypoints/shared/common/Markdown.svelte";
  import StaleStepButton from "@/jetbrains/entrypoints/shared/common/StaleStepButton.svelte";
  import LingeringProgress from "@/jetbrains/entrypoints/shared/chat/LingeringProgress.svelte";

  const { walkthrough, turnId, view, send }: {
    walkthrough: WalkthroughView;
    turnId: TurnView["id"];
    view: ChatView;
    send: (message: WebviewMessage) => void;
  } = $props();

  const staleFrom = $derived(view.staleFrom?.turn === turnId ? view.staleFrom : undefined);
  const rewritten = $derived(rewrittenSteps(view));
  const rewrittenFrom = $derived(rewritten?.turn === turnId ? rewritten.step : undefined);

  const rowColors = $derived.by(() => {
    const theme = themeColors();
    return theme
      ? `--row-current: ${theme.selection}; --row-hover: color-mix(in srgb, ${theme.foreground} 12%, transparent)`
      : "";
  });

  function isCurrent(index: number) {
    return view.cursor?.turn === turnId && view.cursor.stepIndex === index;
  }

  // A heading starts each run of steps in the same area
  function startsRun(index: number) {
    return walkthrough.steps[index]?.area?.label !== walkthrough.steps[index - 1]?.area?.label;
  }
</script>

<!-- The rows take the IDE's own list look: its selection for the current step, a faint wash of its text on hover -->
<Panel style={rowColors} class="walkthrough">
  <HtmlPane html={titleHtml(walkthrough.title)} />
  <Markdown {send} source={walkthrough.summary} />
  <Switch
    class="auto-regenerate"
    isSelected={view.isAutoRegenerate}
    onchange={({ isSelected }) =>
      send({
        type: WalkthroughMessage.SET_AUTO_REGENERATE,
        isOn: isSelected
      })}
  >
    {translate(AUTO_REGENERATE_LABEL)}
  </Switch>
  {#each walkthrough.steps as step, index (index)}
    {#if step.area && startsRun(index)}
      <Label style={`color: ${areaColor({ label: step.area.label, foreground: themeColors()?.foreground })}`} isBold>{step.area.label}</Label>
    {/if}
    <!-- One box with no gap of its own, so a closed progress block takes no room -->
    <Panel class="slot">
      <LingeringProgress isWorking={rewrittenFrom === index} {send} {view} />
      <Panel class="step">
        <!-- The whole row is the button, so the file under the title opens the step too -->
        <Button
          class={["link", { current: isCurrent(index) }]}
          {...isCurrent(index) ? { description: translate(ACCESSIBLE_NAMES.CURRENT_STEP) } : {}}
          label={`${index + 1}. ${step.title}, ${step.location}`}
          onclick={() =>
            send({
              type: WalkthroughMessage.GO_TO,
              turn: turnId,
              stepIndex: index
            })}
        >
          <Label>{index + 1}. {step.title}</Label>
          <Label class="location">{step.location}</Label>
        </Button>
        {#if staleFrom?.step === index && rewrittenFrom === undefined}
          <StaleStepButton {send} {staleFrom} />
        {/if}
      </Panel>
    </Panel>
  {/each}
</Panel>

<style>
  .walkthrough {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
  }

  /* Only the switch and its words press it, not the rest of the row */
  .auto-regenerate {
    align-self: start;
  }

  .slot {
    display: flex;
    flex-direction: column;
    align-items: stretch;
  }

  .step {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .link {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    align-items: start;
    padding: 4px 8px;
    border: none;
    border-radius: 6px;
    background-color: transparent;
    cursor: pointer;
  }

  .link:hover {
    background-color: var(--row-hover, var(--hover));
  }

  .link.current {
    background-color: var(--row-current, light-dark(#d4e2ff, #2e436e));
  }

  /* For rows drawn before the title button went, until the dev server redraws them; remove once it does */
  :global(.link .title) {
    padding: 2px 4px;
    border: none;
    background-color: transparent;
  }

  .location {
    color: var(--muted);
    font-size: 11px;
  }
</style>
