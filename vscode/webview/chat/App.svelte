<script lang="ts">
  import { onMount } from "svelte";
  import { type ChatView, onMessage, parseChatHostMessage } from "@ide-code-walkthrough/shared/protocol";
  import { send } from "@/vscode/webview/lib/host.ts";
  import { handleVoiceMessage, isVoiceHostMessage } from "@/vscode/webview/voice/voice-controller.ts";
  import Header from "./Header.svelte";
  import Messages from "./Messages.svelte";
  import StepCard from "./StepCard.svelte";
  import StepNav from "./StepNav.svelte";
  import ChatComposer from "./ChatComposer.svelte";

  let view = $state<ChatView>();
  let prompt = $state("");
  let promptElement = $state<HTMLTextAreaElement>();

  onMount(() => {
    const stop = onMessage(window, parseChatHostMessage, message => {
      if (isVoiceHostMessage(message)) {
        handleVoiceMessage(message);
        return;
      }

      if (message.type === "state") {
        view = message.data;
        return;
      }

      const { text } = message.data;
      if (text) {
        prompt = text;
      }

      promptElement?.focus();
    });
    send({ type: "ready" });
    return stop;
  });

  function isTyping(target: EventTarget | null): boolean {
    return target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
  }

  // Arrow keys step through the walkthrough unless the user is typing; Escape stops a running answer
  function onKeydown(event: KeyboardEvent): void {
    const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    if (!view || hasModifier || event.defaultPrevented) {
      return;
    }

    if (event.key === "Escape" && view.isBusy) {
      send({ type: "cancel" });
    } else if (!isTyping(event.target) && view.cursor && event.key === "ArrowLeft") {
      send({ type: "previous" });
    } else if (!isTyping(event.target) && view.cursor && event.key === "ArrowRight") {
      send({ type: "next" });
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if view}
  <div class="page">
    <Header {view} />
    <Messages {view} />
    {#if view.cursor && view.stepCount > 0}
      <StepCard />
      <StepNav cursor={view.cursor} {view} />
    {/if}
    <ChatComposer {view} bind:prompt bind:promptElement />
  </div>
{/if}

<style>
  .page {
    --surface: var(--vscode-sideBar-background, var(--vscode-editor-background));

    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--surface);
  }
</style>
