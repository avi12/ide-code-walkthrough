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
      type="button"
      title="New chat: start with a clean slate. The current chat stays in Recents"
      aria-label="New chat"
      onclick={() => send({ type: "reset" })}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
        <path d="M8 3v10M3 8h10" />
      </svg>
    </button>
  </div>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--gap);
    padding: 6px 10px;
    border-bottom: 1px solid var(--divider);
  }

  .agent {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .actions :global(.icon) {
    border-color: var(--input-border);
  }
</style>
