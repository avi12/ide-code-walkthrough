<script generics="Item" lang="ts">
  import { Panel, ScrollPane } from "intellij-svelte/components";
  import type { Snippet } from "svelte";

  // A scrolled list that makes a row only once the user comes near it, and keeps it from then on
  const { items, hasMatch, keyOf, row }: {
    items: readonly Item[];
    /** Whether the search holds the item; undefined while nothing is searched for. */
    hasMatch: ((item: Item) => boolean) | undefined;
    keyOf: (item: Item) => string;
    row: Snippet<[item: Item, isShown: boolean]>;
  } = $props();

  /** The height the page's styles give a row: more than that (an open one) only makes rows sooner. */
  const ROW_HEIGHT = 28;
  /** More rows than the list ever shows at once. */
  const PAGE_ROWS = 20;

  let madeCount = $state(PAGE_ROWS);

  function makeNear({ scrollTop }: { scrollTop: number }) {
    const needed = Math.floor(scrollTop / ROW_HEIGHT) + PAGE_ROWS;
    if (needed > madeCount) {
      madeCount = needed + PAGE_ROWS;
    }
  }

  // A search looks through every item, so its first matches are made too, wherever they are
  const made = $derived.by(() => {
    const matches = new Set(hasMatch === undefined ? [] : items.filter(hasMatch).slice(0, madeCount));
    return items.filter((item, i) => i < madeCount || matches.has(item));
  });
</script>

<ScrollPane class="agent-list" horizontalScrollBarPolicy="never" onscroll={makeNear}>
  <Panel class="agent-rows">
    {#each made as item (keyOf(item))}
      {@render row(item, hasMatch?.(item) ?? true)}
    {/each}
  </Panel>
</ScrollPane>
