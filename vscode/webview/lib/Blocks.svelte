<script lang="ts">
  import type { Block } from "./markdown.ts";
  import Diagram from "./Diagram.svelte";
  import Inlines from "./Inlines.svelte";

  const { items }: { items: readonly Block[] } = $props();
</script>

{#snippet blocks(list: readonly Block[])}
  {#each list as item, index (index)}
    {#if item.kind === "heading"}
      <svelte:element this={`h${Math.min(Math.max(item.depth, 1), 6)}`}><Inlines items={item.children} /></svelte:element>
    {:else if item.kind === "paragraph"}
      <p><Inlines items={item.children} /></p>
    {:else if item.kind === "code"}
      <pre><code>{item.text}</code></pre>
    {:else if item.kind === "mermaid"}
      <Diagram source={item.source} />
    {:else if item.kind === "list"}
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
    {:else if item.kind === "quote"}
      <blockquote>{@render blocks(item.children)}</blockquote>
    {:else if item.kind === "table"}
      <table>
        <thead>
          <tr>
            {#each item.head as cell, cellIndex (cellIndex)}
              <th><Inlines items={cell} /></th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each item.rows as row, rowIndex (rowIndex)}
            <tr>
              {#each row as cell, cellIndex (cellIndex)}
                <td><Inlines items={cell} /></td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <hr />
    {/if}
  {/each}
{/snippet}

{@render blocks(items)}
