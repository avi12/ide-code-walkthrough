<!-- Reads a plain answer aloud: asks the host for it once, then plays and pauses what the host plays. -->
<script lang="ts">
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import { LISTEN_LABELS } from "@ide-code-walkthrough/shared/chat";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { TurnId } from "@ide-code-walkthrough/shared";
  import { answerClip, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { Button, ButtonAppearance, ProgressRing } from "vscode-svelte/components";
  import { AnswerAudio } from "@ide-code-walkthrough/shared/page/answer-audio.svelte.ts";
  import { onMessage, send, sendMessage, stopEach } from "@/vscode/utils/page/host.ts";

  const { turn }: { turn: TurnId } = $props();

  const clip = $derived(answerClip(turn));
  const answer = $derived(new AnswerAudio(turn, send));
  const isLoaded = $derived(Boolean(answer.clip));
  // The host holds one clip: this answer plays only while the host says so, and asks again once another took over
  let isPlaying = $state(false);
  let isCurrent = $state(false);
  const label = $derived(translate(isPlaying ? LISTEN_LABELS.PAUSE : LISTEN_LABELS.PLAY));

  $effect(() =>
    stopEach([
      onMessage(WalkthroughMessage.CLIP_STATE, ({ data }) => {
        isCurrent = data.clip === clip;
        isPlaying = isCurrent && data.isPlaying;
      }),
      onMessage(WalkthroughMessage.ANSWER_NARRATION, ({ data }) => {
        answer.showNarration(data);

        if (data.turn === turn) {
          sendMessage(WalkthroughMessage.CLIP_PLAY, { clip });
        }
      }),
      onMessage(WalkthroughMessage.ANSWER_NARRATION_FAILED, ({ data }) => answer.showFailure(data))
    ])
  );

  function toggle() {
    if (!isLoaded || !isCurrent) {
      answer.request();
      return;
    }

    sendMessage(isPlaying ? WalkthroughMessage.CLIP_PAUSE : WalkthroughMessage.CLIP_PLAY, { clip });
  }
</script>

<div class="listen">
  <Button
    appearance={ButtonAppearance.TRANSPARENT}
    disabled={answer.isPreparing}
    onclick={toggle}
  ><ButtonIcon name={isPlaying ? "debug-pause" : "play"} />{label}</Button>
  {#if answer.isPreparing}
    <ProgressRing aria-hidden="true" label={answer.status} />
  {/if}
  <output class="muted">{answer.status}</output>
</div>

<style>
  .listen {
    --vscode-svelte-progress-ring-size: 12px;
    --vscode-svelte-progress-ring-duration: 900ms;

    display: flex;
    gap: var(--gap);
    align-items: center;
    margin-top: 4px;
  }
</style>
