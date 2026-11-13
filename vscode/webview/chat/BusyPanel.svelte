<script lang="ts">
  import Markdown from "@/vscode/webview/lib/Markdown.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { splitStreaming, streamingNote } from "@/vscode/webview/lib/text.ts";

  const { progress, streamingText }: { progress: string | null; streamingText: string } = $props();
  const split = $derived(splitStreaming(streamingText));
</script>

<section class="busy">
  <div class="progress muted">
    <span class="spinner" aria-hidden="true"></span>
    <span>{progress ?? "Working"}</span>
    <button class="cancel" type="button" onclick={() => send({ type: "cancel" })}>Cancel</button>
  </div>
  {#if split.prose}
    <div class="stream"><Markdown source={split.prose} /></div>
  {/if}
  {#if split.stepsSoFar !== undefined}
    <div class="note muted">{streamingNote(split.stepsSoFar)}</div>
  {/if}
</section>

<style>
  .busy {
    margin-bottom: 12px;
  }

  .progress {
    display: flex;
    align-items: center;
    gap: var(--gap);
  }

  .cancel {
    margin-left: auto;
  }

  .spinner {
    width: 12px;
    height: 12px;
    flex: none;
    border: 2px solid var(--divider);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.9s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: 360deg;
    }
  }

  .stream,
  .note {
    margin-top: 6px;
  }
</style>
