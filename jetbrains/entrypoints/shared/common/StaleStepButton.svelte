<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { ChatView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";

  // Asks for the steps whose code has changed to be written again, from the first of them
  const { staleFrom, send }: {
    staleFrom: NonNullable<ChatView["staleFrom"]>;
    send: (message: WebviewMessage) => void;
  } = $props();
</script>

<IconButton
  icon={IdeIcon.REFRESH}
  label={translate(ACCESSIBLE_NAMES.STALE_STEP)}
  onclick={() =>
    send({
      type: WalkthroughMessage.RELOAD_FROM,
      turn: staleFrom.turn,
      step: staleFrom.step
    })}
  tooltip={translate(TOOLTIPS.STALE_STEP)}
/>
