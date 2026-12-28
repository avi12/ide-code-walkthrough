<script lang="ts">
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  // The picture is drawn by the host and shown by VS Code itself, so the page holds only the way to open it
  const { source }: { source: string } = $props();
</script>

<div class="diagram">
  <button onclick={() => sendMessage(WalkthroughMessage.OPEN_DIAGRAM, { source })} type="button"><ButtonIcon name="open-preview" />{translate("diagram_open")}</button>
</div>

<style>
  .diagram {
    margin-block: 0 0.6em;
    margin-inline: 0;
  }
</style>
