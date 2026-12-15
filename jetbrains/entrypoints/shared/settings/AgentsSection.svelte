<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Panel, Reveal, ScrollPane, SearchField, TextField } from "intellij-svelte/components";
  import { AgentKind } from "#core";
  import type { AgentEntry, FormValues, SettingsForm } from "#core";

  import AgentRow from "@/jetbrains/entrypoints/shared/settings/AgentRow.svelte";
  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // The agents there are, as the IDE's AI Assistant lists them: the command line tools first, then the providers,
  // each a row with its state and one button that sets it up in place
  const { form, agents, baseUrls, onbaseurl, onkeyschange }: {
    form: SettingsForm;
    agents: readonly AgentEntry[];
    baseUrls: FormValues["baseUrls"];
    onbaseurl: (choice: Parameters<SettingsForm["chooseBaseUrl"]>[0]) => Promise<void>;
    onkeyschange: () => Promise<void>;
  } = $props();

  /** The ready ones first, each group in the catalog's order. */
  function readyFirst(entries: readonly AgentEntry[]) {
    return [...entries.filter(entry => entry.isReady), ...entries.filter(entry => !entry.isReady)];
  }

  // What each list's search box holds
  let toolQuery = $state("");
  let providerQuery = $state("");

  /** The entries of one kind whose name holds the query, the ready ones first. */
  function listOf({ kind, query }: { kind: AgentEntry["kind"]; query: string }) {
    const needle = query.trim().toLowerCase();
    return readyFirst(
      agents.filter(entry => entry.kind === kind && entry.name.toLowerCase().includes(needle))
    );
  }

  const tools = $derived(
    listOf({
      kind: AgentKind.TOOL,
      query: toolQuery
    })
  );
  const providers = $derived(
    listOf({
      kind: AgentKind.PROVIDER,
      query: providerQuery
    })
  );

  // The provider whose fields are open, and the key typed there
  let openAgent = $state<string | undefined>();
  let apiKey = $state("");

  function toggle(entry: AgentEntry) {
    apiKey = "";
    openAgent = openAgent === entry.agent ? undefined : entry.agent;
  }

  async function saveApiKey(entry: AgentEntry) {
    await form.saveApiKey({
      providerId: entry.agent,
      key: apiKey
    });
    apiKey = "";
    openAgent = undefined;
    await onkeyschange();
  }

  async function disconnect(entry: AgentEntry) {
    await form.clearApiKey(entry.agent);
    await onkeyschange();
  }

  /** What the row's one button does: connect with a key, take the key away, or open the address. */
  function actionOf(entry: AgentEntry) {
    if (entry.hasKeyField && entry.isReady) {
      return {
        title: translate("jb_disconnect"),
        run: () => disconnect(entry)
      };
    }

    return {
      title: entry.hasKeyField ? translate("jb_connect") : translate("jb_configure"),
      run: () => toggle(entry)
    };
  }
</script>

<SectionHeader>{translate("jb_agents")}</SectionHeader>
<Panel class="indented">
  <Panel class="agent-head">
    <Label class="help agent-help">{translate("jb_tools_help")}</Label>
    <SearchField
      class="agent-search" label={translate("jb_search_agents")}
      placeholder={translate("jb_search_agents")} bind:value={toolQuery} />
  </Panel>
  <ScrollPane class="agent-list" horizontalScrollBarPolicy="never">
    <Panel class="agent-rows">
      {#each tools as entry (entry.agent)}
        <AgentRow {entry} />
      {/each}
    </Panel>
  </ScrollPane>
</Panel>

<SectionHeader>{translate("jb_providers")}</SectionHeader>
<Panel class="indented">
  <Panel class="agent-head">
    <Label class="help agent-help">{translate("jb_providers_help")}</Label>
    <SearchField
      class="agent-search" label={translate("jb_search_providers")}
      placeholder={translate("jb_search_providers")} bind:value={providerQuery} />
  </Panel>
  <ScrollPane class="agent-list" horizontalScrollBarPolicy="never">
    <Panel class="agent-rows">
      {#each providers as entry (entry.agent)}
        {@const action = actionOf(entry)}
        <AgentRow {entry}>
          <Button onclick={action.run}>{action.title}</Button>
        </AgentRow>
        <Reveal isOpen={openAgent === entry.agent}>
          <Panel class="agent-fields">
            {#if entry.hasKeyField}
              <Panel class="row">
                <Label class="name">{translate("jb_api_key")}:</Label>
                <TextField
                  class="field"
                  isPassword
                  label={translate("jb_api_key")}
                  onsubmit={() => saveApiKey(entry)}
                  bind:value={apiKey}
                />
                <Button icon={IdeIcon.SAVE} onclick={() => saveApiKey(entry)}>{translate("jb_save")}</Button>
              </Panel>
            {/if}
            {#if entry.fallbackBaseUrl !== undefined}
              <Panel class="row">
                <Label class="name">{translate("jb_base_url")}:</Label>
                <TextField
                  class="field"
                  label={translate("jb_base_url")}
                  oninput={({ value }) => onbaseurl({ agent: entry.agent, address: value })}
                  placeholder={entry.fallbackBaseUrl}
                  value={baseUrls[entry.agent] ?? ""}
                />
              </Panel>
            {/if}
          </Panel>
        </Reveal>
      {/each}
    </Panel>
  </ScrollPane>
</Panel>
