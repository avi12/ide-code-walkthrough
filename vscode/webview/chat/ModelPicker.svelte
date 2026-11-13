<script lang="ts">
  import type { ModelView } from "@ide-code-walkthrough/shared/protocol";
  import Menu from "@/vscode/webview/lib/Menu.svelte";
  import ModelIcon from "@/vscode/webview/lib/ModelIcon.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { isAuto, isSameOption, modelButtonLabel, modelRows } from "./pickers.ts";

  const { model }: { model: ModelView } = $props();
  const rows = $derived(modelRows(model.options));
  const currentIcon = $derived(model.current.model || model.current.agent);
</script>

<Menu direction="up" label="Model" title="Model for this agent">
  {#snippet trigger()}
    <ModelIcon name={currentIcon} />
    <span class="label">{modelButtonLabel(model.current)}</span>
  {/snippet}
  {#snippet children(close)}
    {#each rows as row (`${row.option.agent}/${row.option.model}`)}
      {#if row.heading}
        <div class="group" role="presentation">
          <ModelIcon name={row.option.agent} />
          <span>{row.heading}</span>
        </div>
      {/if}
      <button
        class="item"
        class:indent={!isAuto(row.option)}
        aria-selected={isSameOption({ first: row.option, second: model.current })}
        onclick={() => {
          close();
          send({ type: "setModel", agent: row.option.agent, model: row.option.model });
        }}
        role="option"
        type="button"
      >
        <ModelIcon name={row.option.model || row.option.agent} />
        <span>
          {#if isAuto(row.option)}
            {modelButtonLabel(row.option)}
          {:else}
            {row.option.model || "Default"}
          {/if}
        </span>
      </button>
    {/each}
  {/snippet}
</Menu>

<style>
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
