<script lang="ts">
  import Blocks from "./Blocks.svelte";
  import { parseMarkdown } from "./markdown.ts";

  const { source }: { source: string } = $props();
  const blocks = $derived(parseMarkdown(source));
</script>

<div class="markdown">
  <Blocks items={blocks} />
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
    padding-left: 1.4em;
  }

  .markdown :global(:is(h1, h2, h3, h4, h5, h6)) {
    margin-block: 0.8em 0.4em;
    margin-inline: 0;
    font-weight: 600;
    font-size: 1.05em;
  }

  .markdown :global(a) {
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
    padding-left: 10px;
    border-left: 3px solid var(--divider);
    color: var(--muted);
  }

  .markdown :global(table) {
    border-collapse: collapse;
  }

  .markdown :global(:is(th, td)) {
    padding: 3px 8px;
    border: 1px solid var(--divider);
  }

  .markdown :global(hr) {
    border: 0;
    border-top: 1px solid var(--divider);
  }
</style>
