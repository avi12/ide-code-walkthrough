<script lang="ts">
  import { CODICONS, ICON_FOLDER } from "@/jetbrains/src/view/art/icon-art.ts";
  import { runtime } from "intellij-svelte/web-apis";
  import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
  import { rememberTextBox } from "@/jetbrains/src/view/memory/text-box-memory.svelte.ts";
  import { TEXT_BOX, type UiMemory } from "@/jetbrains/src/view/memory/ui-memory.ts";
  import { onDestroy, untrack } from "svelte";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Panel, Tab, Tabs, TextArea } from "intellij-svelte/components";
  import { ChoiceScope } from "@ide-code-walkthrough/shared/protocol";
  import type { StepView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import {
    CHANGE_NOTE,
    createReplyDrafts,
    draftIdOf,
    REPLY_COPY,
    REPLY_MODE,
    type ReplyMode
  } from "@ide-code-walkthrough/shared/chat";

  import Pickers from "@/jetbrains/entrypoints/shared/common/Pickers.svelte";

  const { step, icons, memory, send }: {
    step: StepView;
    icons: Icons;
    memory: UiMemory;
    send: (message: WebviewMessage) => void;
  } = $props();

  const MODES: readonly ReplyMode[] = Object.values(REPLY_MODE);
  // What was typed and which tab was open come back after a swap or a restart
  const drafts = createReplyDrafts({
    load: () => memory.read().replyDrafts,
    save: replyDrafts => memory.keep({ replyDrafts })
  });
  untrack(() => {
    const { reply } = memory.read();
    if (reply) {
      drafts.write({
        key: step.draft,
        text: reply
      });
      memory.keep({ reply: "" });
    }
  });
  // Each step has its own, and the card is reused from one step to the next
  let text = $derived(drafts.text(step.draft));
  let selectedIndex = $state(MODES.indexOf(memory.read().replyMode));
  const areas = $state<Partial<Record<ReplyMode, TextArea>>>({});
  // Without a PADE session there is nothing to choose
  const modes = $derived(step.canRequestChange ? MODES : [REPLY_MODE.ASK]);

  const boxMemory = rememberTextBox({
    memory: () => memory,
    box: TEXT_BOX.REPLY,
    area: () => areas[modes[selectedIndex] ?? REPLY_MODE.ASK],
    caret: {
      of: () => draftIdOf(step.draft),
      read: () => drafts.selection(step.draft),
      keep: selection =>
        drafts.select({
          key: step.draft,
          selection
        })
    }
  });

  function write(value: string) {
    text = value;
    drafts.write({
      key: step.draft,
      text: value
    });
  }

  $effect(() => {
    memory.keep({ replyMode: MODES[selectedIndex] ?? REPLY_MODE.ASK });
  });
  onDestroy(() => memory.flush());

  export function focus() {
    focusTab(selectedIndex);
  }

  function focusTab(index: number) {
    areas[modes[index] ?? REPLY_MODE.ASK]?.focus();
  }

  function submit(mode: ReplyMode) {
    const reply = text.trim();
    if (reply) {
      send({
        type: mode,
        text: reply
      });
      write("");
    }
  }
</script>

{#snippet form(mode: ReplyMode)}
  <TextArea
    bind:this={areas[mode]}
    class="reply"
    label={translate(REPLY_COPY[mode].tab)}
    onsubmit={() => submit(mode)}
    placeholder={translate(REPLY_COPY[mode].placeholder)}
    rows={2}
    bind:value={() => text, write}
    {...boxMemory}
  />
  <Panel class="actions">
    <Panel class="space" />
    <!-- Both tabs have the same row; a change is made by the PADE session, with its own model -->
    <Pickers
      effort={step.effort}
      {icons}
      model={step.model}
      scope={ChoiceScope.STEP}
      {send}
      {...mode === REPLY_MODE.CHANGE ? { unavailable: translate(CHANGE_NOTE) } : {}}
    />
    <Button
      class="primary"
      iconSrc={runtime.getURL(`${ICON_FOLDER}/${(mode === REPLY_MODE.ASK ? CODICONS.SEND : CODICONS.EDIT).file}`)}
      isDefault
      onclick={() => submit(mode)}
    >
      {translate(REPLY_COPY[mode].submit)}
    </Button>
  </Panel>
{/snippet}

{#if step.canRequestChange}
  <Tabs
    isUnderlined
    onchange={event => focusTab(event.selectedIndex)}
    onclick={event => focusTab(event.selectedIndex)}
    bind:selectedIndex
  >
    {#each modes as mode (mode)}
      <Tab class="page" title={translate(REPLY_COPY[mode].tab)}>
        {@render form(mode)}
      </Tab>
    {/each}
  </Tabs>
{:else}
  <Panel class="page">
    {@render form(REPLY_MODE.ASK)}
  </Panel>
{/if}

<style>
  .page {
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: stretch;
    padding-top: 6px;

    /* The hand is for the tabs' names, which what is under them would inherit */
    cursor: auto;
  }

  .reply {
    min-height: 48px;
  }

  .actions {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .space {
    flex: 1;
  }
</style>
