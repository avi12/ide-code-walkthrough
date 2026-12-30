<script lang="ts">
  import { Divider, Table } from "vscode-svelte/components";
  import type { TableColumn } from "vscode-svelte/components";
  import { BlockKind, parseMarkdown } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import type { Block, Inline } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import Diagram from "@/vscode/components/Diagram.svelte";
  import Inlines from "@/vscode/components/Inlines.svelte";

  const { source }: { source: string } = $props();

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
      <svelte:element this={item.start === undefined ? "ul" : "ol"} start={item.start}>
        {#each item.items as entry, entryIndex (entryIndex)}
          <li>{@render blocks(entry)}</li>
        {/each}
      </svelte:element>
    {:else if item.kind === BlockKind.QUOTE}
      <blockquote>{@render blocks(item.children)}</blockquote>
    {:else if item.kind === BlockKind.TABLE}
      {const head = $derived(byColumn(item.head))}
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

<div class="markdown">
  {@render blocks(parseMarkdown(source))}
</div>

<style>
  .markdown > :global(:first-child) {
    margin-top: 0;
  }

  .markdown > :global(:last-child) {
    margin-bottom: 0;
  }

  .markdown :global(:is(p, ul, ol, pre, blockquote, table)) {
    margin-block: 0 0.6em;
    margin-inline: 0;
  }

  .markdown :global(:is(ul, ol)) {
    padding-inline-start: 1.4em;
  }

  .markdown :global(:is(h1, h2, h3, h4, h5, h6)) {
    margin-block: 0.8em 0.4em;
    margin-inline: 0;
    font-weight: 600;
    font-size: 1.05em;
  }

  .markdown :global(a) {
    --vscode-svelte-link-active-foreground: var(--link);

    color: var(--link);
  }

  .markdown :global(code) {
    padding: 0.05em 0.3em;
    border-radius: 3px;
    background: var(--code-bg);
    font-family: var(--font-code);
    font-size: calc(var(--font-size-code) * 0.92);
  }

  .markdown :global(pre) {
    overflow-x: auto;
    padding: 8px 10px;
    border: 1px solid var(--divider);
    border-radius: var(--radius);
    background: var(--code-bg);
  }

  .markdown :global(pre code) {
    padding: 0;
    background: none;
  }

  .markdown :global(blockquote) {
    padding-inline-start: 10px;
    border-inline-start: 3px solid var(--divider);
    color: var(--muted);
  }

  .markdown :global(table) {
    --vscode-svelte-table-heading-align: center;
    --vscode-svelte-table-hover-background: transparent;

    width: auto;
    border-collapse: collapse;
    color: inherit;
    font: inherit;
  }

  .markdown :global(:is(th, td)) {
    padding: 3px 8px;
    border: 1px solid var(--divider);
  }

  .markdown :global(hr) {
    --vscode-svelte-divider-margin: 0.5em auto;

    border: 0;
    border-top: 1px solid var(--divider);
  }
</style>
