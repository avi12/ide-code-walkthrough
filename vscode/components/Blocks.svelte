<script lang="ts">
  import { Divider, Table } from "vscode-svelte/components";
  import type { TableColumn } from "vscode-svelte/components";
  import { BlockKind } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import type { Block, Inline } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import Diagram from "@/vscode/components/Diagram.svelte";
  import Inlines from "@/vscode/components/Inlines.svelte";

  const { items }: { items: readonly Block[] } = $props();

  type Cells = readonly (readonly Inline[])[];
  type Row = ReturnType<typeof byColumn>;
  type Column = TableColumn<Row>;

  /** A Markdown table's cells, each under its column's number, as `Table` takes them. */
  function byColumn(cells: Cells) {
    return Object.fromEntries(cells.map((cell, index) => [String(index), cell]));
  }
</script>

{#snippet blocks(list: readonly Block[])}
  {#each list as item, index (index)}
    {#if item.kind === BlockKind.HEADING}
      <svelte:element this={`h${Math.min(Math.max(item.depth, 1), 6)}`}><Inlines items={item.children} /></svelte:element>
    {:else if item.kind === BlockKind.PARAGRAPH}
      <p><Inlines items={item.children} /></p>
    {:else if item.kind === BlockKind.CODE}
      <pre><code>{item.text}</code></pre>
    {:else if item.kind === BlockKind.MERMAID}
      <Diagram source={item.source} />
    {:else if item.kind === BlockKind.LIST}
      {#if item.start === undefined}
        <ul>
          {#each item.items as entry, entryIndex (entryIndex)}
            <li>{@render blocks(entry)}</li>
          {/each}
        </ul>
      {:else}
        <ol start={item.start}>
          {#each item.items as entry, entryIndex (entryIndex)}
            <li>{@render blocks(entry)}</li>
          {/each}
        </ol>
      {/if}
    {:else if item.kind === BlockKind.QUOTE}
      <blockquote>{@render blocks(item.children)}</blockquote>
    {:else if item.kind === BlockKind.TABLE}
      {@const head = byColumn(item.head)}
      <Table columns={Object.keys(head).map(key => ({ key, label: "" }))} rows={item.rows.map(byColumn)}>
        {#snippet heading(column: Column)}
          <Inlines items={head[column.key] ?? []} />
        {/snippet}
        {#snippet cell({ row, column }: { row: Row; column: Column })}
          <Inlines items={row[column.key] ?? []} />
        {/snippet}
      </Table>
    {:else}
      <Divider />
    {/if}
  {/each}
{/snippet}

{@render blocks(items)}
