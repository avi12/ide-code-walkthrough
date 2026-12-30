<script lang="ts">
  import { Label, Panel, ScrollPane, SearchField } from "intellij-svelte/components";
  import type { Snippet } from "svelte";
  import type { AgentEntry } from "@/jetbrains/src/settings/settings-form.ts";

  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // A section of agents with a search box over a scrolled list, which makes a row only once the user comes near it and
  // keeps it from then on
  const { title, help, searchLabel, agents, row }: {
    title: string;
    help: string;
    searchLabel: string;
    agents: readonly AgentEntry[];
    row: Snippet<[entry: AgentEntry, isShown: boolean]>;
  } = $props();

  /** The height the page's styles give a row: more than that (an open one) only makes rows sooner. */
  const ROW_HEIGHT = 28;
  /** More rows than the list ever shows at once. */
  const PAGE_ROWS = 20;

  let query = $state("");
  const wanted = $derived(query.trim().toLowerCase());
  let madeCount = $state(PAGE_ROWS);

  /** Whether the entry's name holds the query; a row that stops matching folds away rather than vanishing. */
  function isMatch(entry: AgentEntry) {
    return entry.name.toLowerCase().includes(wanted);
  }

  function makeNear({ scrollTop }: { scrollTop: number }) {
    const needed = Math.floor(scrollTop / ROW_HEIGHT) + PAGE_ROWS;
    if (needed > madeCount) {
      madeCount = needed + PAGE_ROWS;
    }
  }

  // A search looks through every entry, so its first matches are made too, wherever they are
  const made = $derived.by(() => {
    const matches = new Set(agents.filter(isMatch).slice(0, madeCount));
    return agents.filter((entry, i) => i < madeCount || matches.has(entry));
  });
</script>

<SectionHeader>{title}</SectionHeader>
<Panel class="indented">
  <Panel class="agent-head">
    <Label class="help agent-help">{help}</Label>
    <SearchField class="agent-search" label={searchLabel} placeholder={searchLabel} bind:value={query} />
  </Panel>
  <ScrollPane class="agent-list" horizontalScrollBarPolicy="never" onscroll={makeNear}>
    <Panel class="agent-rows">
      {#each made as entry (entry.agent)}
        {@render row(entry, isMatch(entry))}
      {/each}
    </Panel>
  </ScrollPane>
</Panel>
