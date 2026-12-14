<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { HtmlPane } from "intellij-svelte/components";
  import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { markdownHtml } from "@/jetbrains/src/view/html.ts";

  const { source, send }: {
    source: string;
    send: (message: WebviewMessage) => void;
  } = $props();
</script>

<HtmlPane
  html={markdownHtml(source)}
  onlinkclick={({ href }) =>
    send({
      type: WalkthroughMessage.OPEN_LINK,
      url: href
    })}
/>
