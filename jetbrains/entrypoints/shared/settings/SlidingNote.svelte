<script lang="ts">
  import { textHtml } from "@/jetbrains/src/view/html.ts";
  import { HtmlPane, Panel } from "intellij-svelte/components";

  import KeptReveal from "@/jetbrains/entrypoints/shared/common/KeptReveal.svelte";

  // A line about a field that is there only at times: it slides in and out of view
  const { text }: { text: string | undefined } = $props();
</script>

<KeptReveal value={text}>
  {#snippet children(shown)}
    <Panel class="voice-block">
      <HtmlPane class="help beside-name" html={textHtml(shown)} />
    </Panel>
  {/snippet}
</KeptReveal>
