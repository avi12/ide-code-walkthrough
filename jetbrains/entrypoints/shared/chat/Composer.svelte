<script lang="ts">
  import { CODICONS } from "@/jetbrains/src/view/art/icon-art.ts";
  import { type Icons, iconUrl } from "@/jetbrains/src/view/art/icons.ts";
  import { rememberTextBox } from "@/jetbrains/src/view/memory/text-box-memory.svelte.ts";
  import { TEXT_BOX, type UiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";
  import { directionOfText, translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Panel, ProgressBar, Spinner, TextArea } from "intellij-svelte/components";
  import type { IconedProps } from "intellij-svelte/components";
  import { ChoiceScope, PadeStatus, VoiceTypingState, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { ChatView, VoiceTypingView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import {
    ACCESSIBLE_NAMES,
    insertAtSelection,
    PADE_NOTES,
    PROMPT_PLACEHOLDER,
    voiceTypingMeter,
    voiceTypingTitle
  } from "@ide-code-walkthrough/shared/chat";

  import IconButton from "@/jetbrains/entrypoints/shared/common/IconButton.svelte";
  import Pickers from "@/jetbrains/entrypoints/shared/common/Pickers.svelte";

  // The IDE's own green check and yellow warning, so the state reads by color at a glance
  const PADE_ICONS: Readonly<Record<PadeStatus, NonNullable<IconedProps["icon"]>>> = {
    [PadeStatus.CONNECTED]: "AllIcons.General.InspectionsOK",
    [PadeStatus.FOUND]: "AllIcons.General.Warning"
  };

  let { view, voiceTyping, icons, memory, send, prompt = $bindable() }: {
    view: ChatView;
    voiceTyping: VoiceTypingView;
    icons: Icons;
    memory: UiMemory;
    send: (message: WebviewMessage) => void;
    prompt: string;
  } = $props();

  let area = $state<TextArea>();
  const boxMemory = rememberTextBox({
    memory: () => memory,
    box: TEXT_BOX.PROMPT,
    area: () => area
  });

  export function focus() {
    area?.focus();
  }

  /** Puts what voice typing heard where the caret is, replacing the selection, and leaves the caret after it. */
  export function insert(text: string) {
    const selection = area?.getSelectionRange() ?? {
      selectionStart: prompt.length,
      selectionEnd: prompt.length
    };
    const { value, caret } = insertAtSelection({
      selection: {
        value: prompt,
        ...selection
      },
      text
    });
    prompt = value;
    area?.setSelectionRange({
      selectionStart: caret,
      selectionEnd: caret
    });
    focus();
  }

  function submit() {
    const text = prompt.trim();
    if (text) {
      send({
        type: WalkthroughMessage.ASK,
        text
      });
      prompt = "";
    }
  }

  // The host runs voice typing and puts the text in the prompt; the button only shows where voice typing is
  function pressMic() {
    // At once, not after the host answers: voice typing types into whatever has the keyboard
    focus();
    send({ type: WalkthroughMessage.MIC });
  }

  const micIcon = $derived(
    voiceTyping.state === VoiceTypingState.IDLE ? "AllIcons.CodeWithMe.CwmMicOn" : "AllIcons.Run.Stop"
  );
</script>

<Panel class="composer">
  {#if view.padeStatus}
    <Label class="pade" icon={PADE_ICONS[view.padeStatus]} tooltip={translate(PADE_NOTES[view.padeStatus].detail)}>
      {translate(PADE_NOTES[view.padeStatus].label)}
    </Label>
  {/if}
  <TextArea
    bind:this={area}
    style={`direction: ${directionOfText(prompt)}`}
    class="prompt"
    label={translate(ACCESSIBLE_NAMES.QUESTION)}
    onsubmit={submit}
    placeholder={translate(PROMPT_PLACEHOLDER)}
    rows={3}
    bind:value={prompt}
    {...boxMemory}
  />
  <Panel class="actions">
    {#if view.isMicEnabled}
      <!-- One fixed box for every state, so the controls beside it never move -->
      <Panel class="mic">
        {#if voiceTyping.state === VoiceTypingState.TRANSCRIBING}
          <Spinner tooltip={voiceTypingTitle(voiceTyping)} />
        {:else}
          <IconButton icon={micIcon} onclick={pressMic} tooltip={voiceTypingTitle(voiceTyping)} />
        {/if}
      </Panel>
      {@const meter = voiceTypingMeter(voiceTyping)}
      {#if meter !== null}
        <ProgressBar class="meter" tooltip={voiceTypingTitle(voiceTyping)} value={meter} />
      {/if}
    {/if}
    <Pickers effort={view.effort} {icons} model={view.model} scope={ChoiceScope.CHAT} {send} />
    <Panel class="space" />
    <Button class="primary" iconSrc={iconUrl(CODICONS.SEND.file)} isDefault onclick={submit}>{translate("composer_send")}</Button>
  </Panel>
</Panel>

<style>
  .composer {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
    padding: 8px 4px;
  }

  .prompt {
    min-height: 64px;
    padding: 4px 6px;
  }

  .actions {
    display: flex;
    gap: 1px;
    align-items: center;
  }

  .space {
    flex: 1;
    min-width: 0;
  }

  /* The microphone's loudness while it listens, or the model's download the first time */
  .meter {
    width: 48px;
  }

  /* The least size keeps the box whole in a row that is too narrow */
  .mic {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 28px;
    min-width: 28px;
    height: 28px;
    min-height: 28px;
  }

  /* Too narrow for one row even with the drop-downs down to their icons: one control a row */
  @container (width <= 270px) {
    .actions {
      flex-direction: column;
      align-items: stretch;
    }

    .space {
      display: none;
    }
  }

  .pade {
    color: var(--muted);
    font-size: 11px;
  }
</style>
