<script lang="ts">
  import type { RecentView } from "@ide-code-walkthrough/shared/protocol";
  import Menu from "@/vscode/webview/lib/Menu.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { agoText } from "@/vscode/webview/lib/text.ts";

  const { recents }: { recents: readonly RecentView[] } = $props();
  const now = Date.now();

  const detail = (recent: RecentView): string =>
    [recent.agentName, agoText({ time: recent.updatedAt, now })].filter(Boolean).join(" · ");
</script>

<Menu label="Recent chats" title="Recent chats: pick up an earlier walkthrough where you left off, or clear them out" direction="down" align="end" iconOnly>
  {#snippet trigger()}
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M2.5 8a5.5 5.5 0 1 0 1.7-4M2.5 2.5v2.8h2.8" />
      <path d="M8 5v3.2l2 1.2" />
    </svg>
  {/snippet}
  {#snippet children(close)}
    <div class="recents">
      {#each recents as recent (recent.id)}
        <div class="row">
          <button
            class="item open"
            type="button"
            role="option"
            aria-selected="false"
            onclick={() => {
              close();
              send({ type: "openRecent", id: recent.id });
            }}
          >
            <span class="text">
              <span class="title">{recent.title}</span>
              <span class="detail muted">{detail(recent)}</span>
            </span>
          </button>
          <button
            class="icon ghost delete"
            type="button"
            title="Delete this chat"
            aria-label="Delete this chat"
            onclick={() => send({ type: "deleteRecent", id: recent.id })}>&times;</button
          >
        </div>
      {:else}
        <div class="empty muted">No recent chats</div>
      {/each}
      {#if recents.length > 0}
        <div class="rule"></div>
        <button class="clear" type="button" onclick={() => send({ type: "clearRecents" })}>Delete all</button>
      {/if}
    </div>
  {/snippet}
</Menu>

<style>
  .recents {
    width: min(20em, 100%);
    white-space: normal;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .open {
    flex: 1;
    min-width: 0;
  }

  .text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .detail {
    font-size: 0.85em;
  }

  .delete {
    flex: none;
    min-height: 22px;
  }

  .empty {
    padding: 8px 10px;
  }

  .clear {
    width: 100%;
  }
</style>
