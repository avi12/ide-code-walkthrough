<script lang="ts">
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { ChatView, VoiceTypingView } from "@ide-code-walkthrough/shared/protocol";
  import Composer from "@/vscode/components/Composer.svelte";
  import { Button, ButtonAppearance, IconButton, tooltip } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";
  import EffortPicker from "@/vscode/webview/chat/composer/EffortPicker.svelte";
  import ModelPicker from "@/vscode/webview/chat/composer/ModelPicker.svelte";
  import {
    isVoiceTypingActive,
    PADE_NOTES,
    PROMPT_PLACEHOLDER,
    voiceTypingMeter,
    voiceTypingTitle
  } from "@ide-code-walkthrough/shared/chat";

  let {
    view,
    voiceTyping,
    prompt = $bindable(),
    promptElement = $bindable()
  }: {
    view: ChatView;
    voiceTyping: VoiceTypingView;
    prompt: string;
    promptElement: HTMLTextAreaElement | undefined;
  } = $props();

  function submit() {
    const text = prompt.trim();
    if (text) {
      sendMessage(WalkthroughMessage.ASK, { text });
      prompt = "";
    }
  }

  // The host runs voice typing and puts the text in the prompt; the button only shows where it is
  function toggleMic() {
    // At once, not after the host answers: voice typing types into whatever has the keyboard
    promptElement?.focus();
    sendMessage(WalkthroughMessage.MIC);
  }

  const micTitle = $derived(voiceTypingTitle(voiceTyping));
  const meter = $derived(voiceTypingMeter(voiceTyping));
</script>

<footer>
  {#if view.padeStatus}
    <output class="pade muted" data-status={view.padeStatus}>
      <!-- Only a control can show interest, so the note is one -->
      <button {@attach tooltip(translate(PADE_NOTES[view.padeStatus].detail))} type="button">
        {translate(PADE_NOTES[view.padeStatus].label)}
      </button>
    </output>
  {/if}
  <Composer
    label={translate("reply_label_question")}
    onsubmit={submit}
    placeholder={translate(PROMPT_PLACEHOLDER)}
    bind:value={prompt}
    bind:element={promptElement}
  />
  <div class="actions">
    {#if view.isMicEnabled}
      <div class="mic" data-state={voiceTyping.state}>
        <IconButton
          {@attach tooltip(micTitle)}
          aria-pressed={isVoiceTypingActive(voiceTyping)}
          label={micTitle}
          onclick={toggleMic}
        >
          <svg aria-hidden="true" height="14" viewBox="0 0 16 16" width="14">
            <rect fill="none" height="8" rx="2.5" stroke="currentColor" stroke-width="1.3" width="5" x="5.5" y="1.5" />
            <path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2.5" fill="none" stroke="currentColor" stroke-width="1.3" />
          </svg>
        </IconButton>
        {#if meter !== null}
          <meter aria-label={micTitle} max="1" min="0" value={meter}></meter>
        {/if}
      </div>
    {/if}
    {#if view.model}
      <ModelPicker model={view.model} />
    {/if}
    {#if view.effort}
      <EffortPicker effort={view.effort} />
    {/if}
    <div class="send">
      <Button appearance={ButtonAppearance.PRIMARY} onclick={submit}>
        <ButtonIcon name="send" />{translate("composer_send")}
      </Button>
    </div>
  </div>
</footer>

<style>
  .pade button {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
  }

  footer {
    margin-block-start: auto;
    padding-block: 8px 10px;
    padding-inline: 10px;
    border-top: 1px solid var(--divider);

    /* Room for a question of a few lines before the box has to grow */
    & :global(textarea) {
      min-block-size: 3lh;
    }
  }

  .pade {
    display: flex;
    gap: 6px;
    align-items: center;
    margin-bottom: 6px;

    &::before {
      content: "✓";
      color: var(--vscode-charts-green);
    }

    &[data-status="found"]::before {
      content: "●";
      color: var(--vscode-charts-yellow);
    }
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--gap);
    align-items: center;
    margin-top: 6px;

    /* The model, whose name is long, takes what room the row has, down to a readable width; then the row wraps */
    & > :global(button) {
      flex: 1 1 8em;
      min-width: 0;
      max-width: max-content;
    }
  }

  .send {
    margin-inline-start: auto;
  }

  .mic {
    --icon-button-border: var(--input-border);

    display: flex;
    gap: 4px;
    align-items: center;

    /* Listening: the button reads as on, in the error color VS Code uses for recording */
    &[data-state="starting"],
    &[data-state="listening"] {
      --icon-button-border: var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground));

      color: var(--vscode-errorForeground);
    }

    &[data-state="transcribing"] {
      opacity: 0.6;
    }

    & meter {
      block-size: 6px;
      inline-size: 3em;
    }
  }
</style>
