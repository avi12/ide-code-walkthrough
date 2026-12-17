<script lang="ts">
  import { HtmlPane, Label, Panel } from "intellij-svelte/components";
  import type { StepView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { areaColor } from "@/jetbrains/src/view/art/area-color.ts";
  import { themeColors } from "@/jetbrains/src/view/art/theme-colors.svelte.ts";
  import { titleHtml } from "@/jetbrains/src/view/html.ts";
  import { stepPosition } from "@ide-code-walkthrough/shared/chat";

  import StaleStepButton from "@/jetbrains/entrypoints/shared/common/StaleStepButton.svelte";

  // The step's title, and where its code is
  const { step, send }: {
    step: StepView;
    send: (message: WebviewMessage) => void;
  } = $props();

  const color = $derived(
    step.area &&
    areaColor({
      label: step.area.label,
      foreground: themeColors()?.foreground
    })
  );

  const title = $derived(
    stepPosition({
      index: step.index,
      count: step.count,
      title: step.title
    })
  );
</script>

<Panel class="heading">
  <HtmlPane html={titleHtml(title)} />
  <Panel class="where">
    {#if step.area}
      <!-- Outlined in its own colour, like the VS Code chip; only a panel draws a border -->
      <Panel style={`border-color: ${color}`} class="area">
        <Label style={`color: ${color}`} class="area-name" isBold>
          {step.area.label.toUpperCase()}
        </Label>
      </Panel>
    {/if}
    <Label class="location">{step.location}</Label>
    {#if step.staleFrom}
      <StaleStepButton {send} staleFrom={step.staleFrom} />
    {/if}
  </Panel>
</Panel>

<style>
  .heading {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 2px;
    align-items: stretch;
    min-width: 0;
  }

  .where {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .area {
    display: flex;
    padding: 0 6px;
    border: 1px solid;
    border-radius: 4px;
  }

  .area-name {
    font-size: 10px;
  }

  .location {
    flex: 1;
    min-width: 0;
    color: var(--muted);
    font-family: monospace;
    font-size: 11px;
  }
</style>
