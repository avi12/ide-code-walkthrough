<script lang="ts">
  import type { ChatView } from "@ide-code-walkthrough/shared/protocol";
  import Composer from "@/vscode/webview/lib/Composer.svelte";
  import ReplyTargetToggle from "@/vscode/webview/lib/ReplyTargetToggle.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import EffortPicker from "./EffortPicker.svelte";
  import ModelPicker from "./ModelPicker.svelte";
  import { isVoiceRunning, micTitle } from "./voice.ts";

  let {
    view,
    prompt = $bindable(),
    promptElement = $bindable()
  }: {
     view: ChatView;
     prompt: string;
     promptElement: HTMLTextAreaElement | undefined 
  } = $props();

  const sendLabel = $derived(view.replyTarget === "PADE" ? "Send to PADE" : "Send");

  function submit(): void {
    const text = prompt.trim();
    if (text) {
      send({
         type: "ask",
         text 
      });
      prompt = "";
    }
  }

  function toggleMic(): void {
    // Voice typing types into the prompt; a Gemini Live conversation needs no focus
    if (!view.voice.isLive) {
      promptElement?.focus();
    }

    send({ type: "mic" });
  }
</script>

<footer>
  <Composer
    label="Question"
    onsubmit={submit}
    placeholder="How does ... work?"
    bind:value={prompt}
    bind:element={promptElement}
  />
  <div class="actions">
    {#if view.isMicEnabled}
      <button
        class="icon mic"
        aria-pressed={view.voice.isLive ? isVoiceRunning(view.voice.state) : undefined}
        data-state={view.voice.isLive ? view.voice.state : undefined}
        onclick={toggleMic}
        title={micTitle(view.voice)}
        type="button"
      >
        <svg aria-hidden="true" height="14" viewBox="0 0 16 16" width="14">
          <rect fill="none" height="8" rx="2.5" stroke="currentColor" stroke-width="1.3" width="5" x="5.5" y="1.5" />
          <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2.5" fill="none" stroke="currentColor" stroke-width="1.3" />
        </svg>
      </button>
    {/if}
    {#if view.model}
      <ModelPicker model={view.model} />
    {/if}
    {#if view.effort}
      <EffortPicker effort={view.effort} />
    {/if}
    {#if view.canReplyToPade}
      <ReplyTargetToggle current={view.replyTarget} />
    {/if}
    <button class="primary send" onclick={submit} type="button">{sendLabel}</button>
  </div>
</footer>

<style>
  footer {
    padding: 8px 10px 10px;
    border-top: 1px solid var(--divider);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--gap);
    align-items: center;
    margin-top: 6px;
  }

  /* Pushes Send to the end of whichever row it lands on, including a wrapped one */
  .send {
    margin-inline-start: auto;
  }

  .mic {
    border-color: var(--input-border);
  }

  .mic:is([data-state="LISTENING"], [data-state="SPEAKING"]) {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .mic[data-state="CONNECTING"] {
    animation: pulse 1s ease-in-out infinite alternate;
  }

  .mic[data-state="ERROR"] {
    color: var(--error);
  }

  @keyframes pulse {
    to {
      opacity: 0.3;
    }
  }
</style>
