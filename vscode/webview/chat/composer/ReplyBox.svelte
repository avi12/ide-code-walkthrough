<script lang="ts">
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import { tick } from "svelte";
  import { on } from "svelte/events";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { ChoiceScope } from "@ide-code-walkthrough/shared/protocol";
  import type { StepView } from "@ide-code-walkthrough/shared/protocol";
  import Composer from "@/vscode/components/Composer.svelte";
  import { Button, ButtonAppearance, Tabs } from "vscode-svelte/components";
  import { sendMessage } from "@/vscode/utils/page/host.ts";
  import { replyDrafts, takeLegacyDraft } from "@/vscode/utils/page/reply-draft.ts";
  import EffortPicker from "@/vscode/webview/chat/composer/EffortPicker.svelte";
  import ModelPicker from "@/vscode/webview/chat/composer/ModelPicker.svelte";
  import { keepTyping } from "@/vscode/webview/kept.ts";
  import { CHANGE_NOTE, REPLY_COPY, REPLY_MODE, type ReplyMode } from "@ide-code-walkthrough/shared/chat";

  const { step }: { step: StepView } = $props();
  // Kept per step in the page's state, as a card that moves is loaded in a new page
  let text = $derived.by(() => {
    takeLegacyDraft(step);
    return replyDrafts.text(step.draft);
  });
  let element = $state<HTMLTextAreaElement>();
  $effect(() =>
    element &&
      keepTyping({
        key: "reply",
        field: element
      })
  );
  let chosen = $state<ReplyMode>(REPLY_MODE.ASK);
  // Without a PADE session there is nothing to choose
  const mode = $derived(step.canRequestChange ? chosen : REPLY_MODE.ASK);
  const isChange = $derived(mode === REPLY_MODE.CHANGE);
  const copy = $derived(REPLY_COPY[mode]);
  const tabs = Object.values(REPLY_MODE).map(id => ({
    id,
    label: translate(REPLY_COPY[id].tab)
  }));

  function write(value: string) {
    text = value;
    replyDrafts.write({
      key: step.draft,
      text: value
    });
  }

  export function hasDraft() {
    return text.trim() !== "";
  }

  export function focus() {
    element?.focus();
  }

  // A tab picked with a click is picked to type in; arrow keys leave the focus on the tabs
  function focusOnTabClick(form: HTMLFormElement) {
    return on(form, "click", ({ target }) => {
      if (target instanceof Element && target.closest('[role="tab"]')) {
        void tick().then(focus);
      }
    });
  }

  function submit() {
    const reply = text.trim();
    if (reply) {
      sendMessage(mode, { text: reply });
      write("");
    }
  }
</script>

{#snippet fields()}
  <Composer
    label={isChange ? translate("reply_label_change") : translate("reply_label_question")}
    onescape={() => element?.blur()}
    onsubmit={submit}
    placeholder={translate(copy.placeholder)}
    bind:value={() => text, write}
    bind:element
  />
  <div class="actions">
    <!-- Both tabs have the same row; a change is made by the PADE session, with its own model -->
    <fieldset class="pickers" disabled={isChange} title={isChange ? translate(CHANGE_NOTE) : undefined}>
      {#if step.model}
        <ModelPicker model={step.model} scope={ChoiceScope.STEP} />
      {/if}
      {#if step.effort}
        <EffortPicker effort={step.effort} scope={ChoiceScope.STEP} />
      {/if}
    </fieldset>
    <Button
      appearance={ButtonAppearance.PRIMARY}
      type="submit"
    ><ButtonIcon name={mode === REPLY_MODE.ASK ? "send" : "edit"} />{translate(copy.submit)}</Button>
  </div>
{/snippet}

<form
  {@attach focusOnTabClick}
  onsubmit={event => {
    event.preventDefault();
    submit();
  }}
>
  {#if step.canRequestChange}
    <Tabs label={translate("reply_legend")} {tabs} bind:selected={() => mode, value => (chosen = value ?? REPLY_MODE.ASK)}>
      {#snippet panel()}
        {@render fields()}
      {/snippet}
    </Tabs>
  {:else}
    {@render fields()}
  {/if}
</form>

<style>
  form {
    margin-block: 8px 0;
    margin-inline: 0;
  }

  /* Like the titles of VS Code's panel (Problems, Output, Terminal), with no rule across the card */
  form :global([role="tablist"]) {
    gap: 20px;
    border: 0;
  }

  form :global([role="tab"]) {
    padding-block: 4px;
    font-size: 11px;
    text-transform: uppercase;
  }

  form :global([role="tab"]:focus-visible) {
    outline: 1px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }

  form :global([role="tabpanel"]) {
    padding-block: 6px 0;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--gap);
    justify-content: flex-end;
    align-items: center;
    margin-top: 6px;
  }

  .pickers {
    display: contents;
  }

  .pickers:disabled > :global(*) {
    opacity: 0.5;
  }
</style>
