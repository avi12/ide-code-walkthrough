<script lang="ts">
  import type { Inline } from "./markdown.ts";
  import { send } from "./host.ts";
  import Inlines from "./Inlines.svelte";

  const { items }: { items: readonly Inline[] } = $props();
</script>

{#each items as item, index (index)}
  {#if item.kind === "text"}
    {item.text}
  {:else if item.kind === "strong"}
    <strong><Inlines items={item.children} /></strong>
  {:else if item.kind === "em"}
    <em><Inlines items={item.children} /></em>
  {:else if item.kind === "del"}
    <del><Inlines items={item.children} /></del>
  {:else if item.kind === "code"}
    <code>{item.text}</code>
  {:else if item.kind === "link"}
    <a
      href={item.href}
      onclick={event => {
        event.preventDefault();
        send({ type: "openLink", url: item.href });
      }}><Inlines items={item.children} /></a
    >
  {:else}
    <br />
  {/if}
{/each}
