<script lang="ts">
  import { Role } from "@ide-code-walkthrough/shared";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel, ScrollPane } from "intellij-svelte/components";
  import { onDestroy, untrack } from "svelte";
  import type { Running } from "#core";
  import type { ChatView, TurnView, VoiceTypingView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { AnswerPlayback } from "@/jetbrains/src/audio/answer-playback.svelte.ts";
  import { reportClipFailure } from "@/jetbrains/src/audio/audio-notices.ts";

  import "@/jetbrains/entrypoints/shared/palette.css";
  import "@/jetbrains/entrypoints/shared/walkthrough.css";
  import Activity from "@/jetbrains/entrypoints/shared/chat/Activity.svelte";
  import Composer from "@/jetbrains/entrypoints/shared/chat/Composer.svelte";
  import Header from "@/jetbrains/entrypoints/shared/chat/Header.svelte";
  import StepNav from "@/jetbrains/entrypoints/shared/chat/StepNav.svelte";
  import Turn from "@/jetbrains/entrypoints/shared/chat/Turn.svelte";
  import { ACCESSIBLE_NAMES, EMPTY_CHAT_TEXT, VOICE_TYPING_AT_REST } from "@ide-code-walkthrough/shared/chat";
  import Markdown from "@/jetbrains/entrypoints/shared/common/Markdown.svelte";

  const { binding }: { binding: Running["chat"] } = $props();

  let view = $state<ChatView>();
  // What was typed and not sent comes back after a swap or a restart
  let prompt = $state(untrack(() => binding.memory.read().prompt));
  let composer = $state<ReturnType<typeof Composer>>();
  let voiceTyping = $state.raw<VoiceTypingView>(VOICE_TYPING_AT_REST);
  let messages = $state<ScrollPane>();
  const keptScrollTop = untrack(() => binding.memory.read().chatScrollTop);
  let isScrollRestored = false;

  // Once, as the messages first show: after that the scrolling is the user's
  $effect(() => {
    if (!messages || isScrollRestored) {
      return;
    }

    isScrollRestored = true;

    if (keptScrollTop !== undefined) {
      messages.scrollTo({ top: keptScrollTop });
    }
  });
  // The newest answer, said by a screen reader once it is complete; the answers already there when the chat opens are not
  let announcement = $state("");
  let seenTurnId: TurnView["id"] | null | undefined;

  function announceNewAnswer({ turns, isBusy }: ChatView) {
    if (isBusy) {
      return;
    }

    const newest = turns.findLast(turn => turn.role !== Role.USER);
    const isNew = seenTurnId !== undefined && newest !== undefined && newest.id !== seenTurnId;
    if (isNew) {
      announcement = newest.text;
    }

    seenTurnId = newest?.id ?? null;
  }

  $effect(() => {
    binding.memory.keep({ prompt });
  });
  onDestroy(() => binding.memory.flush());

  function send(message: WebviewMessage) {
    binding.send(message);
  }

  // The answers read aloud use the IDE's own speakers
  const answers = new AnswerPlayback({
    send,
    onFailure: reportClipFailure
  });
  onDestroy(() => answers.dispose());

  $effect(() => {
    const detach = binding.port.attach({
      showState(next) {
        view = next;
        announceNewAnswer(next);
      },
      focusPrompt(next) {
        prompt = next.text || prompt;
        composer?.focus();
      },
      insertPrompt(next) {
        composer?.insert(next.text);
      },
      showVoiceTyping(next) {
        voiceTyping = next;
      },
      showAnswerNarration: narration => answers.showNarration(narration),
      showAnswerNarrationFailed: failure => answers.showFailure(failure)
    });
    // The native parts ask for their state themselves, so they show even where the IDE's browser cannot run
    queueMicrotask(() => send({ type: WalkthroughMessage.READY }));
    return detach;
  });
</script>

<Panel class="chat">
  {#if view}
    <Header icons={binding.icons} {send} {view} />
    <ScrollPane
      bind:this={messages}
      class="fill"
      horizontalScrollBarPolicy="never"
      isStickingToEnd
      label={translate(ACCESSIBLE_NAMES.MESSAGES)}
      onscroll={event => binding.memory.keep({ chatScrollTop: event.scrollTop })}
    >
      <Panel class="messages">
        {#if view.turns.length === 0 && !view.isBusy}
          <Markdown {send} source={translate(EMPTY_CHAT_TEXT)} />
        {/if}
        {#each view.turns as turn (turn.id)}
          <Turn
            answer={answers.states.find(answer => answer.turn === turn.id)}
            listen={id => answers.listen(id)}
            {send}
            {turn}
            {view}
          />
        {/each}
        <Activity {send} {view} />
      </Panel>
    </ScrollPane>
    <Label class="announcer" live="polite">{announcement}</Label>
    {#if view.cursor && view.stepCount > 0}
      <StepNav cursor={view.cursor} {send} {view} />
    {/if}
    <Composer bind:this={composer} icons={binding.icons} memory={binding.memory} {send} {view} {voiceTyping} bind:prompt />
  {/if}
</Panel>

<style>
  .chat {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: stretch;
  }

  .fill {
    flex: 1;
  }

  /* Said by a screen reader, never shown */
  .announcer {
    width: 0;
    height: 0;
  }

  .messages {
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: stretch;
    padding: 10px;
  }
</style>
