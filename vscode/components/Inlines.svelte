<script lang="ts">
  import { InlineKind } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import type { Inline } from "@ide-code-walkthrough/shared/page/markdown/markdown.ts";
  import { openLink } from "@/vscode/utils/page/host.ts";
  import { Link } from "vscode-svelte/components";

  const { items }: { items: readonly Inline[] } = $props();
</script>

{#snippet inlines(list: readonly Inline[])}
  {#each list as item, index (index)}
    {#if item.kind === InlineKind.TEXT}
      {item.text}
    {:else if item.kind === InlineKind.STRONG}
      <strong>{@render inlines(item.children)}</strong>
    {:else if item.kind === InlineKind.EM}
      <em>{@render inlines(item.children)}</em>
    {:else if item.kind === InlineKind.DEL}
      <del>{@render inlines(item.children)}</del>
    {:else if item.kind === InlineKind.CODE}
      <code>{item.text}</code>
    {:else if item.kind === InlineKind.LINK}
      <Link
        href={item.href}
        onclick={(event: MouseEvent) => {
          event.preventDefault();
          void openLink(item.href);
        }}>{@render inlines(item.children)}</Link
      >
    {:else}
      <br />
    {/if}
  {/each}
{/snippet}

{@render inlines(items)}
