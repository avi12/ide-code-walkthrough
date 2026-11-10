<script lang="ts">
  import { BAR_HEIGHTS, effortBars, effortColor } from "./model-icons.ts";

  const { id }: { id: string } = $props();
  const lit = $derived(effortBars(id));
</script>

<svg class="icon" style:color={effortColor(id)} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
  {#each BAR_HEIGHTS as height, index (index)}
    <rect
      x={1.5 + index * 3}
      y={14 - height}
      width="2"
      {height}
      rx="0.8"
      fill="currentColor"
      opacity={index < lit ? 1 : 0.25}
    />
  {/each}
</svg>

<style>
  .icon {
    flex: none;
  }
</style>
