<script lang="ts">
  import type { Snippet } from "svelte";
  import type { Area } from "@ide-code-walkthrough/shared";
  import type { AreaView } from "@ide-code-walkthrough/shared/protocol";
  import { areaHue, isCommonArea } from "@ide-code-walkthrough/shared/page/text.ts";

  const {
    area,
    isPlain = false,
    children
  }: {
    area: AreaView;
    /** Coloured text alone, for a line of details. */
    isPlain?: boolean;
    /** What belongs to the area: it goes under the name, beside a line in the area's colour. */
    children?: Snippet;
  } = $props();
  /** How many of the theme's colours a project's own parts are told apart by, and the hue range each takes. */
  const TONE_COUNT = 6;
  const HUE_RANGE = 360;
  /** The common area whose chip keeps the text's own direction. */
  const SHARED_AREA: Area = "shared";
  const tone = $derived(isCommonArea(area) ? undefined : Math.floor((areaHue(area.label) * TONE_COUNT) / HUE_RANGE));
  const colouring = $derived({
    "data-area": area.id,
    "data-tone": tone,
    "data-turn": area.id && area.id !== SHARED_AREA ? "" : undefined
  });
</script>

<!-- A common area's id picks a theme colour; a project's own part picks one by its name -->
{#if children}
  <div class="area group" {...colouring}>
    <span class="name">{area.label}</span>
    <div class="members">{@render children()}</div>
  </div>
{:else}
  <span class={{ chip: !isPlain, area: true }} {...colouring}>{area.label}</span>
{/if}

<style>
  /* Every part is the theme's own accent turned round the colour wheel, so the set shares the theme's lightness and
     strength and changes with it; the floor on chroma keeps them apart under a greyish accent */
  .area {
    color: var(--muted);
  }

  [data-turn],
  [data-tone] {
    color: oklch(from var(--vscode-textLink-foreground) l max(c, 0.1) calc(h + var(--turn)));
  }

  [data-tone="0"] {
    --turn: 0;
  }

  [data-tone="1"] {
    --turn: 60;
  }

  [data-tone="2"] {
    --turn: 120;
  }

  [data-tone="3"] {
    --turn: 180;
  }

  [data-tone="4"] {
    --turn: 240;
  }

  [data-tone="5"] {
    --turn: 300;
  }

  [data-area="frontend"] {
    --turn: 0;
  }

  [data-area="backend"] {
    --turn: 60;
  }

  [data-area="data"] {
    --turn: 120;
  }

  [data-area="infra"] {
    --turn: 180;
  }

  [data-area="tooling"] {
    --turn: 240;
  }

  .group {
    padding-inline-start: 6px;
    border-inline-start: 2px solid currentColor;
  }

  .name {
    display: block;
    padding-block-end: 4px;
    padding-inline-start: 8px;
    font-weight: 600;
  }

  .members {
    color: var(--fg);
  }

  .chip {
    display: inline-block;
    padding: 0 6px;
    border: 1px solid currentColor;
    border-radius: var(--radius);
    font-weight: 600;
    font-size: 0.78em;
    line-height: 1.5;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    white-space: nowrap;
  }
</style>
