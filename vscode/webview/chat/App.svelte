<script lang="ts">
  import { Key } from "@/vscode/utils/page/keys.ts";
  import { onMount, tick } from "svelte";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { insertAtSelection, VOICE_TYPING_AT_REST } from "@ide-code-walkthrough/shared/chat";
  import { HAS_VS_CODE, onMessage, sendMessage, stopEach } from "@/vscode/utils/page/host.ts";
  import { keepTyping, keptChat } from "@/vscode/webview/kept.ts";
  import Messages from "@/vscode/webview/chat/conversation/Messages.svelte";
  import StepBar from "@/vscode/webview/chat/step/StepBar.svelte";
  import StepCard from "@/vscode/webview/chat/step/StepCard.svelte";
  import ChatComposer from "@/vscode/webview/chat/composer/ChatComposer.svelte";

  // An edit under the development server makes this component anew, and it must not start from an empty page
  const kept = keptChat();
  // Replaced whole by each message of the host, never changed in place
  let view = $state.raw(kept.view);
  let prompt = $state(kept.prompt);
  let promptElement = $state<HTMLTextAreaElement>();
  let voiceTyping = $state.raw(kept.voiceTyping ?? VOICE_TYPING_AT_REST);

  $effect(() => {
    Object.assign(kept, {
      view,
      prompt,
      voiceTyping
    });
  });
  $effect(() =>
    promptElement &&
      keepTyping({
        key: "prompt",
        field: promptElement
      })
  );

  /** Puts what voice typing heard where the caret is, replacing the selection, and leaves the caret after it. */
  async function insertPrompt(text: string) {
    const { value, caret } = insertAtSelection({
      selection: {
        value: prompt,
        selectionStart: promptElement?.selectionStart ?? prompt.length,
        selectionEnd: promptElement?.selectionEnd ?? prompt.length
      },
      text
    });
    prompt = value;
    await tick();
    promptElement?.focus();
    promptElement?.setSelectionRange(caret, caret);
  }

  onMount(() => {
    const stopListening = stopEach([
      onMessage(WalkthroughMessage.STATE, ({ data }) => {
        view = data;
      }),
      onMessage(WalkthroughMessage.FOCUS_PROMPT, ({ data }) => {
        if (data.text) {
          prompt = data.text;
        }

        promptElement?.focus();
      }),
      onMessage(WalkthroughMessage.INSERT_PROMPT, ({ data }) => {
        void insertPrompt(data.text);
      }),
      onMessage(WalkthroughMessage.VOICE_TYPING, ({ data }) => {
        voiceTyping = data;
      })
    ]);
    sendMessage(WalkthroughMessage.READY);
    return stopListening;
  });

  function isTyping(target: EventTarget | null) {
    return target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
  }

  // Arrow keys step through the walkthrough unless the user is typing; Escape stops a running answer
  function onKeydown(event: KeyboardEvent) {
    const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    if (!view || hasModifier || event.defaultPrevented) {
      return;
    }

    const isStopRequest = event.key === Key.ESCAPE && view.isBusy;
    if (isStopRequest) {
      sendMessage(WalkthroughMessage.CANCEL);
    } else if (!isTyping(event.target) && view.cursor && event.key === Key.ARROW_LEFT) {
      sendMessage(WalkthroughMessage.PREVIOUS);
    } else if (!isTyping(event.target) && view.cursor && event.key === Key.ARROW_RIGHT) {
      sendMessage(WalkthroughMessage.NEXT);
    }
  }
</script>

<svelte:window onfocus={() => sendMessage(WalkthroughMessage.REFRESH_PADE)} onkeydown={onKeydown} />

{#if view}
  <div class="page">
    <Messages {view} />
    <!-- VS Code shows the step beside its code, in a card of its own, so the chat only moves between steps -->
    {#if view.cursor && view.stepCount > 0}
      {#if HAS_VS_CODE}
        <StepBar cursor={view.cursor} {view} />
      {:else}
        <StepCard />
      {/if}
    {/if}
    <ChatComposer {view} {voiceTyping} bind:prompt bind:promptElement />
  </div>
{/if}

<style>
  .page {
    --surface: var(--vscode-sideBar-background, var(--vscode-editor-background));
    --fg: var(--vscode-sideBar-foreground, var(--vscode-foreground));

    display: flex;
    flex-direction: column;
    height: 100vh;
    background: var(--surface);
    color: var(--fg);
  }
</style>
