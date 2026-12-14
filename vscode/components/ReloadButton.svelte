<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { StaleFromView } from "@ide-code-walkthrough/shared/protocol";
  import { IconButton, tooltip } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  import "@vscode/codicons/dist/codicon.css";

  const { staleFrom }: { staleFrom: StaleFromView } = $props();
  const TITLE = translate("tooltip_stale_step");
</script>

<IconButton
  {@attach tooltip(TITLE)}
  label={TITLE}
  onclick={() => sendMessage(WalkthroughMessage.RELOAD_FROM, { turn: staleFrom.turn, step: staleFrom.step })}
><span class="codicon codicon-refresh" aria-hidden="true"></span></IconButton>
