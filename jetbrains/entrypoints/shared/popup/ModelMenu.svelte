<script lang="ts">
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Label, Panel, SearchField, Tree } from "intellij-svelte/components";
  import type { ChoiceScope, ModelView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
  import type { Icons } from "@/jetbrains/src/view/art/icons.ts";
  import { modelMenu, ModelRowKind } from "@/jetbrains/src/view/menus.ts";

  // The popup of the model button: a search box over the agents, each opening onto its models
  const { model, scope, icons, onchoose }: {
    model: ModelView;
    scope: ChoiceScope;
    icons: Icons;
    onchoose: (message: WebviewMessage) => void;
  } = $props();

  let query = $state("");

  const menu = $derived(
    modelMenu({
      model,
      icons,
      query,
      scope
    })
  );

  function choose(id: string | null) {
    const press = id === null ? undefined : menu.rows.get(id)?.press;
    if (press) {
      onchoose(press);
    }
  }

  // Enter in the search box takes the first model it left
  function chooseFirst() {
    choose([...menu.rows].find(([, row]) => row.press)?.[0] ?? null);
  }
</script>

<Panel class="menu">
  <SearchField
    label={translate("picker_search_models")}
    oninput={({ value }) => (query = value)}
    onsubmit={chooseFirst}
    placeholder={translate("picker_search_models")}
    value={query}
  />
  {#if menu.nodes.length === 0}
    <Label class="empty">{translate("picker_no_models")}</Label>
  {:else}
    <Tree
      class="models"
      isLeafUnindented
      isSingleClickActivated
      label={translate("picker_model")}
      nodes={menu.nodes}
      onactivate={({ id }) => choose(id)}
      selectedId={menu.currentId}
    >
      {#snippet node({ id })}
        {@const row = menu.rows.get(id)}
        {#if row}
          <!-- The add action is not a model: it sits flush with the agents, set apart, with its own icon -->
          <Panel class={["row", { action: row.kind === ModelRowKind.ACTION }]}>
            {#if row.kind === ModelRowKind.ACTION}
              <Label icon="AllIcons.General.Add">{row.title}</Label>
            {:else}
              <!-- Every model, and an agent that is one model by itself, keeps the room of the checkmark, so their names
                   line up -->
              {#if row.press}
                <Panel class="check">
                  {#if row.isChecked}
                    <Label icon="AllIcons.Actions.Checked" label={translate("picker_current")} />
                  {/if}
                </Panel>
              {/if}
              <Label class={{ group: !row.press }} {...row.iconSrc ? { iconSrc: row.iconSrc } : {}}>{row.title}</Label>
            {/if}
          </Panel>
        {/if}
      {/snippet}
    </Tree>
  {/if}
</Panel>

<style>
  .menu {
    display: flex;
    flex-direction: column;
    gap: 4px;
    align-items: stretch;
  }

  .models {
    height: 290px;
  }

  .row {
    display: flex;
    gap: 4px;
    align-items: center;
    padding: 2px 0;
  }

  .check {
    display: flex;
    width: 16px;
  }

  .group {
    font-weight: 700;
  }

  /* Set off from the agents above it */
  .action {
    padding-top: 6px;
  }

  .empty {
    padding: 8px;
    color: var(--muted);
  }
</style>
