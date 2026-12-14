<script lang="ts">
  import { BAR_HEIGHTS, effortBars, effortColor } from "@ide-code-walkthrough/shared/page/effort-icons.ts";

  const { id }: { id: string } = $props();
  const lit = $derived(effortBars(id));
</script>

<svg style:color={effortColor(id)} class="icon" aria-hidden="true" height="16" viewBox="0 0 16 16" width="16">
  {#each BAR_HEIGHTS as height, index (index)}
    <rect
      fill="currentColor"
      {height}
      opacity={index < lit ? 1 : 0.25}
      rx="0.8"
      width="2"
      x={1.5 + index * 3}
      y={14 - height}
    />
  {/each}
</svg>

<style>
  .icon {
    flex: none;
  }
</style>
