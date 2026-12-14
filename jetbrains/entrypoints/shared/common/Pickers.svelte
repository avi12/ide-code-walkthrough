<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { ComboBox, Panel } from "intellij-svelte/components";
  import type { ChoiceScope, EffortView, ModelView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
  import { effortRows } from "@/jetbrains/src/view/menus.ts";
  import { modelButtonLabel } from "@ide-code-walkthrough/shared/chat";
  import { PICKER_COPY, TOOLTIPS } from "@ide-code-walkthrough/shared/chat";

  import ModelMenu from "@/jetbrains/entrypoints/shared/popup/ModelMenu.svelte";
  import PopupButton from "@/jetbrains/entrypoints/shared/popup/PopupButton.svelte";

  // Each surface keeps its own choice, so every pick says whose it is
  const { model, effort, scope, icons, send, unavailable }: {
    model: ModelView | null;
    effort: EffortView | null;
    scope: ChoiceScope;
    icons: Icons;
    send: (message: WebviewMessage) => void;
    /** Why neither can be picked here; they are then shown dimmed, with this for their tooltip. */
    unavailable?: string;
  } = $props();

  // A drop-down too narrow for its choice adds the choice to its tooltip by itself
  const efforts = $derived(
    effort
      ? effortRows({
        effort,
        icons,
        scope
      })
      : []
  );
</script>

{#if model}
  <PopupButton
    name={translate(PICKER_COPY.MODEL)}
    iconSrc={icons.model(model.current, model.icons)}
    isEnabled={!unavailable}
    label={modelButtonLabel(model.current)}
    tooltip={unavailable ?? translate(TOOLTIPS.MODEL)}
  >
    {#snippet menu(close)}
      <ModelMenu
        {icons}
        {model}
        onchoose={message => {
          close();
          send(message);
        }}
        {scope}
      />
    {/snippet}
  </PopupButton>
{/if}
{#if effort}
  <!-- The box gives up the width in a narrow tool window; the drop-down alone would not -->
  <Panel class="effort">
    <ComboBox
      class="level"
      isCutOffValueInTooltip
      isEnabled={!unavailable}
      items={efforts}
      label={translate(PICKER_COPY.EFFORT)}
      onchange={({ selectedIndex }) => {
        const chosen = efforts[selectedIndex];
        if (chosen) {
          send(chosen.press);
        }
      }}
      selectedIndex={efforts.findIndex(row => row.id === effort.current)}
      tooltip={unavailable ?? translate(TOOLTIPS.EFFORT)}
    />
  </Panel>
{/if}

<style>
  /* Shrinks to its icon and arrow in a narrow tool window; the tooltip says the choice */
  .effort {
    display: flex;
    width: 124px;
    min-width: 56px;
  }

  .level {
    width: 100%;
    min-width: 0;
  }
</style>
