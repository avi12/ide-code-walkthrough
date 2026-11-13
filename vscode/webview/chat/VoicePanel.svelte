<script lang="ts">
  import type { VoiceView } from "@ide-code-walkthrough/shared/protocol";
  import { VOICE_WORDING } from "./voice.ts";

  const { voice }: { voice: VoiceView } = $props();
</script>

<section class="voice" data-state={voice.state}>
  <div class="status muted">
    <span class="dot" aria-hidden="true"></span>
    <span>{VOICE_WORDING[voice.state].label}</span>
  </div>
  {#if voice.error}
    <div class="error">{voice.error}</div>
  {/if}
  {#if voice.captions.length > 0}
    <ol aria-live="polite">
      {#each voice.captions as caption, index (index)}
        <li data-open={caption.isOpen} data-speaker={caption.speaker}>
          <span class="speaker muted">
            {#if caption.speaker === "USER"}
              You:
            {:else}
              Gemini:
            {/if}
          </span>
          <span class="text">{caption.text}</span>
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .voice {
    margin-bottom: 12px;
    padding: 6px 10px;
    border-left: 3px solid var(--divider);
  }

  .voice:is([data-state="LISTENING"], [data-state="SPEAKING"]) {
    border-left-color: var(--accent);
  }

  .voice[data-state="ERROR"] {
    border-left-color: var(--error);
  }

  .status {
    display: flex;
    gap: var(--gap);
    align-items: center;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--divider);
  }

  [data-state="LISTENING"] .dot,
  [data-state="SPEAKING"] .dot {
    background: var(--accent);
  }

  [data-state="CONNECTING"] .dot,
  [data-state="SPEAKING"] .dot {
    animation: pulse 1000ms ease-in-out infinite alternate;
  }

  [data-state="ERROR"] .dot {
    background: var(--error);
  }

  @keyframes pulse {
    to {
      opacity: 0.3;
    }
  }

  .error {
    margin-top: 4px;
    color: var(--error);
  }

  ol {
    margin-block: 6px 0;
    margin-inline: 0;
    padding: 0;
    list-style: none;
  }

  li {
    margin-top: 2px;
  }

  [data-speaker="USER"] {
    font-style: italic;
  }

  .speaker {
    margin-right: 4px;
  }

  [data-open="true"] .text {
    border-bottom: 1px dotted var(--muted);
  }
</style>
