<script lang="ts">
  import { ICON_FOLDER, PRIMARY_ICONS } from "@/jetbrains/src/view/art/icon-art.ts";
  import { runtime } from "intellij-svelte/web-apis";
  import { SkipDirection } from "@/shared/src/narration/text/sentences.ts";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Panel } from "intellij-svelte/components";
  import type { StepView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { ACCESSIBLE_NAMES, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";

  const { step, isPlaying, isLoaded, ontoggle, onskip, send }: {
    step: StepView;
    isPlaying: boolean;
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
    <Button
      class={["play", "primary"]}
      iconSrc={runtime.getURL(`${ICON_FOLDER}/${(isPlaying ? PRIMARY_ICONS.PAUSE : PRIMARY_ICONS.PLAY).file}`)}
      isDefault
      label={playLabel}
      onclick={ontoggle}
      tooltip={playLabel}
    />
  {/if}
  <Panel class="pager">
    <IconButton
      icon={IdeIcon.PREVIOUS}
      isEnabled={step.index > 0}
      label={translate(TOOLTIPS.PREVIOUS_STEP)}
      onclick={() => send({ type: WalkthroughMessage.PREVIOUS })}
      tooltip={translate(TOOLTIPS.PREVIOUS_STEP)}
    />
    <IconButton
      icon={IdeIcon.NEXT}
      isEnabled={step.index < step.count - 1}
      label={translate(TOOLTIPS.NEXT_STEP)}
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

  .pager {
    display: flex;
    gap: 2px;
    align-items: center;
    padding: 2px 4px;
    border: 1px solid light-dark(#c9ccd6, #4e5157);
    border-radius: 14px;
  }
</style>
