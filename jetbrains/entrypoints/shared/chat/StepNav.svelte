<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel } from "intellij-svelte/components";
  import type { ChatView, StepCursor, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import { stepPosition, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";

  const { view, cursor, send }: {
    view: ChatView;
    cursor: StepCursor;
    send: (message: WebviewMessage) => void;
  } = $props();

  const position = $derived(
    stepPosition({
      index: cursor.stepIndex,
      count: view.stepCount,
      title: view.currentStepTitle
    })
  );
</script>

<Panel class="nav">
  <IconButton
    icon={IdeIcon.PREVIOUS}
    isEnabled={cursor.stepIndex > 0}
    onclick={() => send({ type: WalkthroughMessage.PREVIOUS })}
    tooltip={translate(TOOLTIPS.PREVIOUS_STEP)}
  />
  <Label class="position" live="polite" tooltip={position}>{position}</Label>
  <IconButton
    icon={IdeIcon.NEXT}
    isEnabled={cursor.stepIndex < view.stepCount - 1}
    onclick={() => send({ type: WalkthroughMessage.NEXT })}
    tooltip={translate(TOOLTIPS.NEXT_STEP)}
  />
</Panel>

<style>
  .nav {
    display: flex;
    gap: 6px;
    align-items: center;
    padding: 4px 8px;
  }

  .position {
    flex: 1;
  }
</style>
