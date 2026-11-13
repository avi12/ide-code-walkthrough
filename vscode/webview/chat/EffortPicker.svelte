<script lang="ts">
  import type { EffortView } from "@ide-code-walkthrough/shared/protocol";
  import EffortIcon from "@/vscode/webview/lib/EffortIcon.svelte";
  import Menu from "@/vscode/webview/lib/Menu.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { currentEffortLevel, effortMenuLevels } from "./pickers.ts";

  const { effort }: { effort: EffortView } = $props();
  const current = $derived(currentEffortLevel(effort));
</script>

<Menu direction="up" label="Effort" title="How hard the model thinks">
  {#snippet trigger()}
    <EffortIcon id={current.id} />
    <span>{current.label}</span>
  {/snippet}
  {#snippet children(close)}
    {#each effortMenuLevels(effort) as level (level.id)}
      <button
        class="item"
        aria-selected={level.id === effort.current}
        onclick={() => {
          close();
          send({ type: "setEffort", effort: level.id });
        }}
        role="option"
        type="button"
      >
        <EffortIcon id={level.id} />
        <span>{level.label}</span>
      </button>
    {/each}
  {/snippet}
</Menu>
