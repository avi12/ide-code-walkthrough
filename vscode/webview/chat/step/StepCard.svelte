<script lang="ts">
  import { Key } from "@/vscode/utils/page/keys.ts";
  import { onMount, tick } from "svelte";
  import { stepPosition } from "@ide-code-walkthrough/shared/chat";
  import { type StepHostMessage, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import AreaChip from "@/vscode/components/AreaChip.svelte";
  import Diagram from "@/vscode/components/Diagram.svelte";
  import Markdown from "@/vscode/components/Markdown.svelte";
  import ReloadButton from "@/vscode/components/ReloadButton.svelte";
  import { onMessage, sendMessage, stopEach } from "@/vscode/utils/page/host.ts";
  import { pageHost, remoteClipHost } from "@/vscode/utils/page/page-host.ts";
  import { StepSession } from "@ide-code-walkthrough/shared/page/step-session.svelte.ts";
  import Controls from "@/vscode/webview/chat/step/Controls.svelte";
  import ReplyBox from "@/vscode/webview/chat/composer/ReplyBox.svelte";
  import StepThread from "@/vscode/webview/chat/step/StepThread.svelte";
  import Subtitles from "@/vscode/webview/chat/step/Subtitles.svelte";

  let reply = $state<ReturnType<typeof ReplyBox>>();

  const { onshown, onheight }: {
    onshown?: () => void;
    /** Told how tall the card is with nothing scrolled, whenever that changes. */
    onheight?: (pixels: number) => void;
  } = $props();
  let body = $state<HTMLDivElement>();
  let content = $state<HTMLDivElement>();

  // A new height means a new page for a host that gives the card a fixed one, so a reply being typed holds it off
  function watchHeight(card: HTMLElement) {
    const observer = new ResizeObserver(() => {
      const isHeld = !body || reply?.hasDraft();
      if (isHeld || !body) {
        return;
      }

      const { marginTop, marginBottom } = getComputedStyle(card);
      const scrolled = body.scrollHeight - body.clientHeight;
      onheight?.(Math.ceil(card.offsetHeight + scrolled + parseFloat(marginTop) + parseFloat(marginBottom)));
    });
    observer.observe(card);

    if (content) {
      observer.observe(content);
    }

    return () => observer.disconnect();
  }

  const session = new StepSession(pageHost);
  const { player } = session;
  const step = $derived(session.step);
  const status = $derived(session.status);
  const spans = $derived(session.spans);

  async function togglePlay() {
    await session.togglePlay();
  }

  onMount(() => {
    async function showStep(message: StepHostMessage) {
      await session.receive(message);
    }
    const stopListening = stopEach([
      onMessage(WalkthroughMessage.FOCUS_REPLY, () => reply?.focus()),
      onMessage(WalkthroughMessage.CLIP_STATE, ({ data }) => remoteClipHost.receive(data)),
      onMessage(WalkthroughMessage.STEP, async message => {
        await showStep(message);
        await tick();
        onshown?.();
      }),
      onMessage(WalkthroughMessage.NARRATION, showStep),
      onMessage(WalkthroughMessage.NARRATION_FAILED, showStep)
    ]);
    return () => {
      stopListening();
      player.stop();
    };
  });

  function isInteractive(target: EventTarget | null) {
    return (
      target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement || target instanceof HTMLButtonElement
    );
  }

  // Space reads the step aloud, unless the user is typing or on a button; the chat page owns the arrow keys
  async function onKeydown(event: KeyboardEvent) {
    const hasModifier = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
    const shouldTogglePlayback = step?.isNarrationEnabled && event.key === Key.SPACE && !hasModifier && !isInteractive(event.target);
    if (shouldTogglePlayback) {
      event.preventDefault();
      await togglePlay();
    }
  }
</script>

<svelte:window onfocus={() => sendMessage(WalkthroughMessage.REFRESH_PADE)} onkeydown={onKeydown} />

{#if step}
  <article class="card" {@attach onheight && watchHeight}>
    <header>
      <div class="heading">
        <h2>
          {stepPosition({
            index: step.index,
            count: step.count,
            title: step.title
          })}
          {#if step.staleFrom}
            <ReloadButton staleFrom={step.staleFrom} />
          {/if}
        </h2>
        <span class="where">
          {#if step.area}
            <AreaChip area={step.area} />
          {/if}
          <span class="location mono muted">{step.location}</span>
        </span>
      </div>
      <Controls onplay={togglePlay} {player} {step} />
    </header>

    <div bind:this={body} class="body">
      <div bind:this={content} class="content">
        {#if status}
          <p class="status muted">{status}</p>
        {/if}
        {#if spans}
          <Subtitles currentWord={player.currentWord} {spans} />
        {/if}

        <div class="explanation"><Markdown source={step.explanation} /></div>
        {#if step.mermaid}
          <Diagram source={step.mermaid} />
        {/if}

        <StepThread {step} />
      </div>
    </div>
    <ReplyBox bind:this={reply} {step} />
  </article>
{/if}

<style>
  .card {
    display: flex;
    flex: 0 1 auto;
    flex-direction: column;
    min-height: min(var(--step-card-min-height, 0px), calc(100vh - 8px));
    margin-block: var(--step-card-margin-block, 0 8px);
    margin-inline: var(--step-card-margin-inline, 10px);
    padding-block: 8px 10px;
    padding-inline: 12px;
    border: 1px solid var(--divider);
    border-inline-start: 3px solid var(--accent);
    border-radius: var(--radius);
    background: var(--step-card-background, var(--code-bg));
  }

  /* Keeps the margins of what is read inside what is measured */
  .content {
    display: flow-root;
  }

  /* Only what is read scrolls: the header's controls and the reply box stay in sight */
  .body {
    flex: 1 1 auto;
    overflow-y: auto;
    min-height: 0;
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

  /* Beside the area's label, wrapping within what is left of the row */
  .location {
    flex: 1 1 10em;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .status {
    margin-block: 0 6px;
  }

  .explanation {
    margin-bottom: 6px;
  }
</style>
