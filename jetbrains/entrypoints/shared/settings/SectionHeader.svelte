<script lang="ts">
  import { Label, Panel, Separator } from "intellij-svelte/components";
  import type { Snippet } from "svelte";

  const { children }: { children: Snippet } = $props();
</script>

<Panel class="header">
  <Label class="title">{@render children()}</Label>
  <Separator class="rule" />
</Panel>
