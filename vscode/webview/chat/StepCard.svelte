<script lang="ts">
  import { onMount } from "svelte";
  import {
    onMessage,
    parseStepHostMessage,
    type StepKey,
    type StepView,
    type SubtitleSpan
  } from "@ide-code-walkthrough/shared/protocol";
  import AreaChip from "@/vscode/webview/lib/AreaChip.svelte";
  import Diagram from "@/vscode/webview/lib/Diagram.svelte";
  import Markdown from "@/vscode/webview/lib/Markdown.svelte";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { NarrationPlayer } from "@/vscode/webview/lib/narration.svelte.ts";
  import Controls from "./Controls.svelte";
  import ReplyBox from "./ReplyBox.svelte";
  import Subtitles from "./Subtitles.svelte";

  let step = $state<StepView>();
  let status = $state<string>();
  let spans = $state<readonly SubtitleSpan[]>();
  let isRequested = false;
  let currentKey: StepKey | undefined;
  let reply = $state<ReturnType<typeof ReplyBox>>();

  const player = new NarrationPlayer(sentence => send({
    type: "narrationFocus",
    sentence 
  }));

  function requestNarration() {
    if (isRequested) {
      return;
    }

    isRequested = true;
    status = "Preparing the voice...";
    send({ type: "narrate" });
  }

  function togglePlay() {
    if (player.isPlaying) {
      player.pause();
    } else if (player.isLoaded) {
      void player.play();
    } else {
      requestNarration();
    }
  }

  onMount(() => {
    const stop = onMessage({
      source: window,
      parse: parseStepHostMessage,
      handler(message) {
        switch (message.type) {
          case "step": {
            const next = message.data;
            const isNewStep = next.key !== currentKey;
            if (isNewStep) {
              currentKey = next.key;
              player.stop();
              isRequested = false;
              spans = undefined;
              status = undefined;
            }

            step = next;

            if (isNewStep && next.isAutoPlay && next.isNarrationEnabled) {
              requestNarration();
            }

            return;
          }
          case "narration": {
            if (message.data.key !== currentKey) {
              return;
            }

            status = undefined;
            player.load(message.data);
            spans = message.data.spans;
            void player.play().then(isPlaying => {
              if (!isPlaying) {
                status = "Press play to listen";
              }
            });
            return;
          }
          case "narrationFailed": {
            if (message.data.key !== currentKey) {
              return;
            }

            isRequested = false;
            status = message.data.message;
            return;
          }
          case "focusReply":
            reply?.focus();
            return;
        }
      }
    });
    return () => {
      stop();
      player.stop();
    };
  });

  function isInteractive(target: EventTarget | null) {
    return (
      target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || target instanceof HTMLButtonElement
    );
  }

  // Space reads the step aloud, unless the user is typing or on a button; the chat page owns the arrow keys
  function onKeydown(event: KeyboardEvent) {
    const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    const shouldTogglePlayback = step?.isNarrationEnabled && event.key === " " && !hasModifier && !isInteractive(event.target);
    if (shouldTogglePlayback) {
      event.preventDefault();
      togglePlay();
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if step}
  <article class="card">
    <header>
      <div class="heading">
        <h2>{step.title}</h2>
        <span class="where">
          {#if step.area}
            <AreaChip area={step.area} />
          {/if}
          <span class="location mono muted">{step.location}</span>
        </span>
      </div>
      <Controls onplay={togglePlay} {player} {step} />
    </header>

    {#if status}
      <div class="status muted">{status}</div>
    {/if}
    {#if spans}
      <Subtitles currentWord={player.currentWord} {spans} />
    {/if}

    <div class="explanation"><Markdown source={step.explanation} /></div>
    {#if step.mermaid}
      <Diagram source={step.mermaid} />
    {/if}

    <ReplyBox bind:this={reply} {step} />
  </article>
{/if}

<style>
  .card {
    flex: 0 1 auto;
    overflow-y: auto;
    min-height: 0;
    margin-block: 0 8px;
    margin-inline: 10px;
    padding-block: 8px 10px;
    padding-inline: 12px;
    border: 1px solid var(--divider);
    border-left: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--code-bg);
  }

  header {
    display: flex;
    gap: var(--gap);
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 6px;
  }

  .heading {
    flex: 1 1 0;
    min-width: 0;
  }

  h2 {
    margin: 0;
    font-weight: 600;
    font-size: 1.05em;
  }

  .where {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .location {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .status {
    margin-bottom: 6px;
  }

  .explanation {
    margin-bottom: 6px;
  }
</style>
