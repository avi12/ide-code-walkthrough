<script lang="ts">
  import type { Inline } from "./markdown.ts";
  import { send } from "./host.ts";

  const { items }: { items: readonly Inline[] } = $props();
</script>

{#snippet inlines(list: readonly Inline[])}
  {#each list as item, index (index)}
    {#if item.kind === "text"}
      {item.text}
    {:else if item.kind === "strong"}
      <strong>{@render inlines(item.children)}</strong>
    {:else if item.kind === "em"}
      <em>{@render inlines(item.children)}</em>
    {:else if item.kind === "del"}
      <del>{@render inlines(item.children)}</del>
    {:else if item.kind === "code"}
      <code>{item.text}</code>
    {:else if item.kind === "link"}
      <a
        href={item.href}
        onclick={event => {
          event.preventDefault();
          send({ type: "openLink", url: item.href });
        }}>{@render inlines(item.children)}</a
      >
    {:else}
      <br />
    {/if}
  {/each}
{/snippet}

{@render inlines(items)}
