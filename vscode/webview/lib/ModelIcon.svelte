<script lang="ts">
  import { BADGES, modelIconFor } from "./model-icons.ts";

  const { name }: { name: string } = $props();
  const icon = $derived(modelIconFor(name));
</script>

<!-- The glyphs are this extension's own constants (model-icons.ts), never agent text -->
<svg
  class="icon"
  style:color={icon.color}
  width="16"
  height="16"
  viewBox="0 0 16 16"
  aria-hidden="true"
  fill="none"
  stroke="currentColor"
  stroke-width="1.3"
  stroke-linejoin="round"
  stroke-linecap="round"
>
  {#if icon.badge}
    <g transform="scale(.8)">{@html icon.glyph}</g>
    <circle class="badge-bg" cx="12" cy="12" r="4.2" stroke="none" />
    <g class="badge">{@html BADGES[icon.badge]}</g>
  {:else}
    {@html icon.glyph}
  {/if}
</svg>

<style>
  .icon {
    flex: none;
  }

  .badge-bg {
    fill: var(--menu-bg);
  }

  .badge {
    color: var(--fg);
    stroke-width: 1.1;
  }
</style>
