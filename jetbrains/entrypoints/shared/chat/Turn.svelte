<script lang="ts">
  import { Role } from "@ide-code-walkthrough/shared";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, HtmlPane, Label, Panel, Spinner } from "intellij-svelte/components";
  import type { ChatView, TurnView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { AnswerState } from "@/jetbrains/src/audio/answer-playback.svelte.ts";
  import { textHtml } from "@/jetbrains/src/view/html.ts";
  import { LISTEN_LABELS } from "@ide-code-walkthrough/shared/chat";

  import Markdown from "@/jetbrains/entrypoints/shared/common/Markdown.svelte";
  import Walkthrough from "@/jetbrains/entrypoints/shared/chat/Walkthrough.svelte";

  const { turn, view, answer, listen, send }: {
    turn: TurnView;
    view: ChatView;
    answer: AnswerState | undefined;
    listen: (turn: TurnView["id"]) => void;
    send: (message: WebviewMessage) => void;
  } = $props();
</script>

{#if turn.role === Role.USER}
  <Panel class="user">
    <HtmlPane html={textHtml(turn.text)} />
  </Panel>
{:else}
  <Panel class="turn">
    {#if turn.text}
      <Markdown {send} source={turn.text} />
      {#if !turn.walkthrough}
        <Panel class="listen">
          <Button
            icon={answer?.isPlaying ? IdeIcon.PAUSE : IdeIcon.PLAY}
            isEnabled={!answer?.isPreparing}
            onclick={() => listen(turn.id)}
          >
            {translate(answer?.isPlaying ? LISTEN_LABELS.PAUSE : LISTEN_LABELS.PLAY)}
          </Button>
          {#if answer?.isPreparing}
            <Spinner />
          {/if}
          <Label class="status" live="polite">{answer?.status ?? ""}</Label>
        </Panel>
      {/if}
    {/if}
    {#if turn.walkthrough}
      <Walkthrough {send} turnId={turn.id} {view} walkthrough={turn.walkthrough} />
    {/if}
  </Panel>
{/if}

<style>
  .user {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 8px 10px;
    border-radius: 8px;
    background-color: var(--user-fill);
  }

  .turn {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
  }

  .listen {
    display: flex;
    gap: 8px;
    align-items: center;
  }

  .status {
    flex: 1;
    color: var(--muted);
  }
</style>
