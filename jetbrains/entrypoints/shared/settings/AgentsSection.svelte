<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Link, Panel, Reveal, ScrollPane, SearchField, TextField } from "intellij-svelte/components";
  import { open } from "intellij-svelte/web-apis";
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

  /** Whether the entry's name holds the query; a row that stops matching folds away rather than vanishing. */
  function matches({ entry, query }: { entry: AgentEntry; query: string }) {
    return entry.name.toLowerCase().includes(query.trim().toLowerCase());
  }

  const tools = $derived(readyFirst(agents.filter(entry => entry.kind === AgentKind.TOOL)));
  const providers = $derived(readyFirst(agents.filter(entry => entry.kind === AgentKind.PROVIDER)));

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

  // The registry agent being installed, whose button waits
  let installing = $state<string | undefined>();

  async function install(entry: AgentEntry) {
    installing = entry.agent;
    try {
      await form.install(entry.agent);
      await onkeyschange();
    } finally {
      installing = undefined;
    }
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
        icon: IdeIcon.CANCEL,
        run: () => disconnect(entry)
      };
    }

    // The chevron says the button opens fields below the row, and which way it goes now
    return {
      title: entry.hasKeyField ? translate("jb_connect") : translate("jb_configure"),
      icon: openAgent === entry.agent ? IdeIcon.COLLAPSE : IdeIcon.EXPAND,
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
        <AgentRow {entry} isShown={matches({ entry, query: toolQuery })}>
          {#if entry.canInstall}
            <Button isEnabled={installing !== entry.agent} onclick={() => install(entry)}>
              {#if installing === entry.agent}
                {translate("jb_installing")}{:else}{translate("jb_install")}{/if}
            </Button>
          {/if}
        </AgentRow>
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
        <AgentRow {entry} isShown={matches({ entry, query: providerQuery })}>
          <Button icon={action.icon} onclick={action.run}>{action.title}</Button>
        </AgentRow>
        <Reveal isOpen={openAgent === entry.agent && matches({ entry, query: providerQuery })}>
          <Panel class="agent-fields">
            {#if entry.setupPage !== undefined}
              <Link onclick={() => open(entry.setupPage ?? "")} tooltip={entry.setupPage}>
                {#if entry.hasKeyField}
                  {translate("jb_get_api_key")}{:else}{translate("jb_get_server")}{/if}
              </Link>
            {/if}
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
