<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel } from "intellij-svelte/components";
  import type { ChatView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
  import { recentRows } from "@/jetbrains/src/view/menus.ts";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import RecentChats from "@/jetbrains/entrypoints/shared/popup/RecentChats.svelte";

  const { view, icons, send }: {
    view: ChatView;
    icons: Icons;
    send: (message: WebviewMessage) => void;
  } = $props();

  const rows = $derived(
    recentRows({
      recents: view.recents,
      now: Date.now(),
      model: view.model,
      icons
    })
  );
  const hasWalkthrough = $derived(view.turns.some(turn => turn.walkthrough !== null));
</script>

<Panel class="header">
  <Label class="agent">{view.agentName ?? ""}</Label>
  <RecentChats {rows} {send} />
  {#if hasWalkthrough}
    <IconButton
      icon="AllIcons.General.InspectionsEye"
      label={translate(ACCESSIBLE_NAMES.TOGGLE_EDITOR)}
      onclick={() => send({ type: WalkthroughMessage.TOGGLE_EDITOR })}
      tooltip={translate(TOOLTIPS.TOGGLE_EDITOR)}
    />
  {/if}
  <IconButton
    icon="AllIcons.General.Add"
    label={translate(ACCESSIBLE_NAMES.NEW_CHAT)}
    onclick={() => send({ type: WalkthroughMessage.RESET })}
    tooltip={translate(TOOLTIPS.NEW_CHAT)}
  />
</Panel>

<style>
  .header {
    display: flex;
    gap: 4px;
    align-items: center;
    padding: 4px 8px;
  }

  .agent {
    flex: 1;
    min-width: 0;
    color: var(--muted);
  }
</style>
