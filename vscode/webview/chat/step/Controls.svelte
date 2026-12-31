<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import { IconButton, ProgressRing, tooltip } from "vscode-svelte/components";
  import type { NarrationPlayer } from "@ide-code-walkthrough/shared/page/narration.svelte.ts";
  import StepMove from "@/vscode/webview/chat/step/StepMove.svelte";

  const { step, player, isPreparing, onplay }: {
    step: StepView;
    player: NarrationPlayer;
    isPreparing: boolean;
    onplay: () => void;
  } = $props();
  const playLabel = $derived.by(() => {
    if (isPreparing) {
      return translate("voice_preparing");
    }

    return translate(player.isPlaying ? "tooltip_pause" : "tooltip_play");
  });
</script>

<div class="controls">
  {#if step.isNarrationEnabled}
    <div class={["skips", { unloaded: !player.isLoaded }]}>
      <IconButton
        {@attach tooltip(translate("tooltip_back_sentence"))}
        disabled={!player.isLoaded}
        label={translate("label_back_sentence")}
        onclick={() => player.skip(-1)}
      >
        <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
          <path d="M2 1.5h1.5v9H2zM10.5 1.5v9L4.5 6z" fill="currentColor" />
        </svg>
      </IconButton>
      <IconButton
        {@attach tooltip(translate("tooltip_forward_sentence"))}
        disabled={!player.isLoaded}
        label={translate("tooltip_forward_sentence")}
        onclick={() => player.skip(1)}
      >
        <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
          <path d="M8.5 1.5H10v9H8.5zM1.5 1.5v9L7.5 6z" fill="currentColor" />
        </svg>
      </IconButton>
    </div>
    <div class="play">
      <IconButton
        {@attach tooltip(playLabel)}
        aria-busy={isPreparing}
        aria-pressed={player.isPlaying}
        label={playLabel}
        onclick={onplay}
      >
        {#if isPreparing}
          <ProgressRing aria-hidden="true" label={playLabel} />
        {:else}
          <svg aria-hidden="true" height="12" viewBox="0 0 12 12" width="12">
            {#if player.isPlaying}
              <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" fill="currentColor" />
            {:else}
              <path d="M3 1.5v9l7.5-4.5z" fill="currentColor" />
            {/if}
          </svg>
        {/if}
      </IconButton>
    </div>
  {/if}
  <div class="pager">
    <StepMove disabled={step.index <= 0} />
    <StepMove disabled={step.index >= step.count - 1} isNext />
  </div>
</div>

<style>
  .controls {
    display: flex;
    flex: none;
    gap: 4px;
    align-items: center;
  }

  .skips {
    display: flex;
    gap: 4px;
  }

  /* Always in the row, only unseen until a clip is loaded, so loading one does not push the play button aside */
  .unloaded {
    visibility: hidden;
  }

  /* Reading aloud is the row's one action, so it alone is filled */
  .play {
    --vscode-svelte-button-radius: 50%;
    --vscode-svelte-button-background: var(--accent);
    --vscode-svelte-button-foreground: var(--accent-fg);
    --icon-button-hover-background: var(--accent-hover);
    --icon-button-padding: 0;
    --icon-button-min-width: var(--control-height);
    --icon-button-border: transparent;
    --vscode-svelte-progress-ring-size: 12px;
    --vscode-svelte-progress-ring-color: currentColor;
    --vscode-svelte-progress-ring-duration: 900ms;

    margin-inline-end: 4px;
  }

  /* Previous and next read as one control: a single pill around quiet buttons */
  .pager {
    --step-arrow-cap: round;
    --step-arrow-width: 1.5;
    --vscode-svelte-button-radius: 50%;
    --icon-button-padding: 0;
    --icon-button-min-width: var(--control-height);
    --icon-button-border: transparent;

    display: flex;
    align-items: center;
    border: 1px solid color-mix(in sRGB, var(--fg) 18%, transparent);
    border-radius: var(--control-height);
  }
</style>
