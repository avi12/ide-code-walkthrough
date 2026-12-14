<script lang="ts">
  import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Panel, Separator } from "intellij-svelte/components";
  import type { WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { RecentRow } from "@/jetbrains/src/view/menus.ts";
  import { ACCESSIBLE_NAMES, RECENTS_COPY, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import PopupButton from "@/jetbrains/entrypoints/shared/popup/PopupButton.svelte";

  const { rows, send }: {
    rows: readonly RecentRow[];
    send: (message: WebviewMessage) => void;
  } = $props();

  const heading = $derived(rows.length > 0 ? translate(RECENTS_COPY.TITLE) : translate(RECENTS_COPY.EMPTY));
</script>

<PopupButton name={translate(ACCESSIBLE_NAMES.RECENTS)} icon="AllIcons.Vcs.History" tooltip={translate(TOOLTIPS.RECENTS)}>
  {#snippet menu(close)}
    <Label class="heading">{heading}</Label>
    {#each rows as row (row.key)}
      <Panel class="chat">
        <Button
          class="open"
          label={`${row.title}, ${row.detail}`}
          onclick={() => {
            close();
            send(row.press);
          }}
          tooltip={row.title}
        >
          <Label iconSrc={row.iconSrc} />
          <Panel class="text">
            <Label class="title" tooltip={row.title}>{row.title}</Label>
            <Label class="detail">{row.detail}</Label>
          </Panel>
        </Button>
        <Button
          class="delete"
          icon={IdeIcon.DELETE}
          label={`${translate(RECENTS_COPY.DELETE)}: ${row.title}`}
          onclick={() => send(row.remove)}
          tooltip={translate(RECENTS_COPY.DELETE)}
        />
      </Panel>
    {/each}
    {#if rows.length > 0}
      <Separator />
      <Button class="clear" icon={IdeIcon.DELETE} onclick={() => send({ type: WalkthroughMessage.CLEAR_RECENTS })}>
        {translate(RECENTS_COPY.DELETE_ALL)}
      </Button>
    {/if}
  {/snippet}
</PopupButton>

<style>
  .heading {
    padding: 4px 8px;
    color: var(--muted);
  }

  .chat {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .open {
    display: flex;
    flex: 1;
    gap: 8px;
    align-items: center;
    min-width: 0;
    padding: 4px 8px;
    border: none;
    border-radius: 4px;
    background-color: transparent;
    cursor: pointer;
  }

  /* The IDE's tooltip wraps a long title at this width */
  .open::-intellij-tooltip,
  .title::-intellij-tooltip {
    max-width: 280px;
  }

  /* The row's own background shows through the words: only the row is lit, not a box behind each line */
  .text,
  .title,
  .detail {
    background-color: transparent;
  }

  .text {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
  }

  .title {
    min-width: 0;
    cursor: pointer;
  }

  .detail {
    min-width: 0;
    color: var(--muted);
    cursor: pointer;
  }

  .delete {
    width: 32px;
    height: 32px;
    border: none;
    border-radius: 4px;
    background-color: transparent;
    cursor: pointer;
  }

  .clear {
    padding: 4px 8px;
    border: none;
    border-radius: 4px;
    background-color: transparent;
    color: var(--danger);
    cursor: pointer;
  }

  .open:hover,
  .open:focus,
  .delete:hover,
  .delete:focus,
  .clear:hover,
  .clear:focus {
    background-color: var(--hover);
  }
</style>
