<script lang="ts">
  import type { AreaView } from "@ide-code-walkthrough/shared/protocol";
  import { areaHue, isCommonArea } from "./text.ts";

  const { area }: { area: AreaView } = $props();
  const ownColor = $derived(isCommonArea(area) ? undefined : `hsl(${areaHue(area.label)} 60% 55%)`);
</script>

<!-- A common area's id picks a theme colour; a project's own part gets a hue from its text -->
<span class="chip" data-area={area.id} style:--area-color={ownColor}>{area.label}</span>

<style>
  .chip {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid currentColor;
    border-radius: var(--radius);
    color: var(--area-color, var(--muted));
    font-size: 0.78em;
    font-weight: 600;
    letter-spacing: 0.04em;
    line-height: 1.5;
    text-transform: uppercase;
    white-space: nowrap;
  }

  [data-area="frontend"] {
    --area-color: var(--vscode-charts-blue);
  }

  [data-area="backend"] {
    --area-color: var(--vscode-charts-purple);
  }

  [data-area="shared"] {
    --area-color: var(--vscode-descriptionForeground);
  }

  [data-area="data"] {
    --area-color: var(--vscode-charts-green);
  }

  [data-area="infra"] {
    --area-color: var(--vscode-charts-orange);
  }

  [data-area="tooling"] {
    --area-color: var(--vscode-charts-yellow);
  }
</style>
