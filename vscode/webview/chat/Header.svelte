<script lang="ts">
  import type { ChatView } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "@/vscode/webview/lib/host.ts";
  import RecentsMenu from "./RecentsMenu.svelte";

  const { view }: { view: ChatView } = $props();
</script>

<header>
  <span class="agent muted">{view.agentName ?? ""}</span>
  <div class="actions">
    <RecentsMenu recents={view.recents} />
    <button
      class="icon"
      aria-label="New chat"
      onclick={() => send({ type: "reset" })}
      title="New chat: start with a clean slate. The current chat stays in Recents"
      type="button"
    >
      <svg aria-hidden="true" fill="none" height="16" stroke="currentColor" stroke-linecap="round" stroke-width="1.6" viewBox="0 0 16 16" width="16">
        <path d="M8 3v10M3 8h10" />
      </svg>
    </button>
  </div>
</header>

<style>
  header {
    display: flex;
    gap: var(--gap);
    justify-content: space-between;
    align-items: center;
    padding: 6px 10px;
    border-bottom: 1px solid var(--divider);
  }

  .agent {
    overflow: hidden;
    min-width: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .actions :global(.icon) {
    border-color: var(--input-border);
  }
</style>
