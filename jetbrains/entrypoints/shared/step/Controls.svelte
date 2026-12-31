<script lang="ts">
  import { PRIMARY_ICONS } from "@/jetbrains/src/view/art/icon-art.ts";
  import { iconUrl } from "@/jetbrains/src/view/art/icons.ts";
  import { SkipDirection } from "@/shared/src/narration/text/sentences.ts";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Panel, Spinner } from "intellij-svelte/components";
  import type { StepView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";

  const { step, isPlaying, isPreparing, isLoaded, ontoggle, onskip, send }: {
    step: StepView;
    isPlaying: boolean;
    isPreparing: boolean;
    isLoaded: boolean;
    ontoggle: () => void;
    onskip: (direction: SkipDirection) => void;
    send: (message: WebviewMessage) => void;
  } = $props();

  const playLabel = $derived(translate(isPlaying ? TOOLTIPS.PAUSE : TOOLTIPS.PLAY));
</script>

<Panel class="controls">
  {#if step.isNarrationEnabled}
    <!-- Skipping by sentence needs a loaded clip, so the two buttons come with it -->
    {#if isLoaded}
      <IconButton
        icon="AllIcons.Actions.Play_first"
        label={translate(ACCESSIBLE_NAMES.BACK_SENTENCE)}
        onclick={() => onskip(SkipDirection.BACK)}
        tooltip={translate(TOOLTIPS.BACK_SENTENCE)}
      />
      <IconButton
        icon="AllIcons.Actions.Play_last"
        label={translate(ACCESSIBLE_NAMES.FORWARD_SENTENCE)}
        onclick={() => onskip(SkipDirection.FORWARD)}
        tooltip={translate(TOOLTIPS.FORWARD_SENTENCE)}
      />
    {/if}
    {#if isPreparing}
      <!-- In the button's place and of its size, so nothing beside it moves while the voice is prepared -->
      <Panel class="preparing">
        <Spinner label={translate("voice_preparing")} tooltip={translate("voice_preparing")} />
      </Panel>
    {:else}
      <Button
        class={["play", "primary"]}
        iconSrc={iconUrl((isPlaying ? PRIMARY_ICONS.PAUSE : PRIMARY_ICONS.PLAY).file)}
        isDefault
        label={playLabel}
        onclick={ontoggle}
        tooltip={playLabel}
      />
    {/if}
  {/if}
  <Panel class="pager">
    <IconButton
      icon={IdeIcon.PREVIOUS}
      isEnabled={step.index > 0}
      onclick={() => send({ type: WalkthroughMessage.PREVIOUS })}
      tooltip={translate(TOOLTIPS.PREVIOUS_STEP)}
    />
    <IconButton
      icon={IdeIcon.NEXT}
      isEnabled={step.index < step.count - 1}
      onclick={() => send({ type: WalkthroughMessage.NEXT })}
      tooltip={translate(TOOLTIPS.NEXT_STEP)}
    />
  </Panel>
</Panel>

<style>
  .controls {
    display: flex;
    gap: 6px;
    align-items: center;
  }

  .play {
    width: 36px;
    cursor: pointer;
  }

  .preparing {
    display: flex;
    justify-content: center;
    align-items: center;
    box-sizing: border-box;
    width: 36px;
    height: 26px;
    border: 1px solid var(--card-border);
    border-radius: 6px;
  }

  .pager {
    display: flex;
    gap: 2px;
    align-items: center;
    padding: 2px 4px;
    border: 1px solid var(--card-border);
    border-radius: 14px;
  }
</style>
