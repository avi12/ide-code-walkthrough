<script lang="ts">
  import { Role } from "@ide-code-walkthrough/shared";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { HtmlPane, Panel, ScrollPane } from "intellij-svelte/components";
  import { onDestroy, untrack } from "svelte";
  import type { StepEmbedProps } from "@/jetbrains/src/ide/editor-calls.ts";
  import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { nativeClipHost } from "@/jetbrains/src/audio/native-clip.ts";
  import { subtitlesHtml, textHtml } from "@/jetbrains/src/view/html.ts";
  import { shownSteps } from "@/jetbrains/src/view/memory/swap-memory.ts";
  import { StepSession } from "@ide-code-walkthrough/shared/page/step-session.svelte.ts";

  import "@/jetbrains/entrypoints/shared/palette.css";
  import "@/jetbrains/entrypoints/shared/walkthrough.css";
  import Markdown from "@/jetbrains/entrypoints/shared/common/Markdown.svelte";
  import Controls from "@/jetbrains/entrypoints/shared/step/Controls.svelte";
  import Diagram from "@/jetbrains/entrypoints/shared/step/Diagram.svelte";
  import ReplyBox from "@/jetbrains/entrypoints/shared/step/ReplyBox.svelte";
  import StepHeading from "@/jetbrains/entrypoints/shared/step/StepHeading.svelte";

  // The step card shown under the code: one for the whole walkthrough, which the host moves from step to step
  const { drawDiagram, icons, memory, port, send: sendToHost }: StepEmbedProps = $props();

  // There is one card, so one name
  const CARD = "step";
  let step = $state(shownSteps.take(CARD));
  let reply = $state<ReturnType<typeof ReplyBox>>();
  let body = $state<ScrollPane>();
  const keptScroll = untrack(() => memory.read().stepScroll);
  let isScrollRestored = false;

  // Once, as the card first shows its text, and only for the step that was scrolled
  $effect(() => {
    if (!body || !step || isScrollRestored) {
      return;
    }

    isScrollRestored = true;

    if (keptScroll?.key === step.key) {
      body.scrollTo({ top: keptScroll.top });
    }
  });

  function send(message: WebviewMessage) {
    sendToHost(message);
  }

  // The narration plays on the IDE's own speakers; the session is the same one the VS Code page runs
  const session = new StepSession({
    send,
    clipHost: nativeClipHost(),
    // A card swapped in for this one does not read the same step aloud again
    shownKey: untrack(() => step?.key)
  });
  const { player } = session;
  onDestroy(() => {
    shownSteps.keep({
      name: CARD,
      value: step
    });
    player.stop();
  });

  $effect(() => {
    const detach = port.attach({
      showStep(next) {
        if (next.key !== step?.key) {
          send({ type: WalkthroughMessage.REFRESH_PADE });
        }

        step = next;
        session.showStep(next);
      },
      showNarration(view) {
        void session.playNarration(view);
      },
      showNarrationFailed: view => session.failNarration(view),
      focusReply() {
        reply?.focus();
      }
    });
    // The native parts ask for their state themselves, so they show even where the IDE's browser cannot run
    queueMicrotask(() => send({ type: WalkthroughMessage.READY }));
    return detach;
  });
</script>

<Panel class="card">
  {#if step}
    <Panel class="top">
      <StepHeading {send} {step} />
      <Controls
        isLoaded={player.isLoaded}
        isPlaying={player.isPlaying}
        isPreparing={session.isPreparing}
        onskip={direction => player.skip(direction)}
        ontoggle={async () => await session.togglePlay()}
        {send}
        {step}
      />
    </Panel>
    <!-- Only what is between the title and the reply box scrolls, where the card has too little height -->
    <ScrollPane
      bind:this={body}
      class="body"
      horizontalScrollBarPolicy="never"
      onscroll={event => {
        if (step) {
          memory.keep({
            stepScroll: {
              key: step.key,
              top: event.scrollTop
            }
          });
        }
      }}
    >
      <Panel class="content">
        {#if session.status}
          <HtmlPane class="muted" html={textHtml(session.status)} />
        {/if}
        {#if session.spans}
          <!-- The words being spoken open out under the buttons, instead of jumping the card's text down -->
          <Panel class="narration">
            <HtmlPane
              html={subtitlesHtml({
                spans: session.spans,
                currentWord: player.currentWord
              })}
            />
          </Panel>
        {/if}
        <Markdown {send} source={step.explanation} />
        {#if step.mermaid}
          <Diagram draw={drawDiagram} isPlaying={player.isPlaying} source={step.mermaid} />
        {/if}
        {#each step.thread as message, index (index)}
          <Panel class={["message", { user: message.role === Role.USER }]}>
            <Markdown {send} source={message.text} />
          </Panel>
        {/each}
        {#if step.progress}
          <HtmlPane class="muted" html={textHtml(step.progress)} />
        {/if}
      </Panel>
    </ScrollPane>
    <ReplyBox bind:this={reply} {icons} {memory} {send} {step} />
  {/if}
</Panel>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
    padding: 10px 12px;
    border: 1px solid var(--card-border);
    border-radius: 8px;
  }

  /* As tall as what it holds, so the card grows with it, and shrinks where the editor has less room */
  .body {
    flex: 1 1 auto;
    min-height: 0;
  }

  .content {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
  }

  /* The title and where the code is on the left, the controls in the top corner */
  .top {
    display: flex;
    gap: 8px;
    align-items: flex-start;
  }

  .muted {
    color: var(--muted);
  }

  .narration {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    animation: narration-reveal 450ms ease-out;
  }

  /* Past its last frame the panel takes its natural height, however long the narration is */
  @keyframes narration-reveal {
    from {
      max-height: 0;
    }

    to {
      max-height: 240px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .narration {
      animation: none;
    }
  }

  .message {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 4px 8px;
    border-radius: 6px;
  }

  .user {
    background-color: var(--user-fill);
  }
</style>
