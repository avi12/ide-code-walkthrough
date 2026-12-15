<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Link, Panel, Reveal, ScrollPane, SearchField, TextField } from "intellij-svelte/components";
  import { open } from "intellij-svelte/web-apis";
  import { AgentKind } from "#core";
  import type { AgentEntry, FormValues, SettingsForm, VerifyResult } from "#core";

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

  // A row keeps the place it first had while the page is open, so adding or removing an agent never moves it (or
  // the focus on its button)
  // Not reactive: it is written while the list is derived
  const places: Record<string, number> = {};
  function inPlace(entries: readonly AgentEntry[]) {
    for (const entry of entries) {
      places[entry.agent] ??= Object.keys(places).length;
    }

    return entries.toSorted((first, second) => (places[first.agent] ?? 0) - (places[second.agent] ?? 0));
  }

  const tools = $derived(inPlace(readyFirst(agents.filter(entry => entry.kind === AgentKind.TOOL))));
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

  // Each provider's last check, shown in place of its status until the page reads the agents again
  let checks = $state<Record<string, VerifyResult | "pending">>({});

  async function verify(entry: AgentEntry) {
    checks = {
      ...checks,
      [entry.agent]: "pending"
    };
    const result = await form.verify({
      agent: entry.agent,
      typedKey: apiKey
    });
    checks = {
      ...checks,
      [entry.agent]: result ?? {
        isOk: false,
        message: ""
      }
    };
  }

  // The agent being added, and what stops it: its button turns Cancel meanwhile
  let adding = $state<
    | {
      agent: string;
      stop: AbortController;
    }
    | undefined
  >();

  async function add(entry: AgentEntry) {
    const stop = new AbortController();
    adding = {
      agent: entry.agent,
      stop
    };
    try {
      await form.install({
        agent: entry.agent,
        signal: stop.signal
      });
      await onkeyschange();
    } catch (error) {
      if (!stop.signal.aborted) {
        console.error(error);
      }
    } finally {
      adding = undefined;
    }
  }

  async function remove(entry: AgentEntry) {
    await form.remove(entry.agent);
    await onkeyschange();
  }

  /**
   * A tool row's one button, which stays the same button as it turns from Add to Cancel to Remove, so focus stays
   * on it: undefined when the row has nothing to do.
   */
  function toolAction(entry: AgentEntry) {
    if (adding?.agent === entry.agent) {
      const { stop } = adding;
      return {
        title: translate("jb_cancel"),
        icon: IdeIcon.CANCEL,
        tooltip: "",
        run: () => stop.abort()
      };
    }

    if (entry.canRemove) {
      return {
        title: translate("jb_remove"),
        icon: IdeIcon.REMOVE,
        tooltip: translate("jb_remove_note"),
        run: () => remove(entry)
      };
    }

    if (entry.canInstall) {
      return {
        title: translate("jb_install"),
        icon: IdeIcon.ADD,
        tooltip: translate("jb_install_note"),
        run: () => add(entry)
      };
    }

    return undefined;
  }

  async function disconnect(entry: AgentEntry) {
    await form.clearApiKey(entry.agent);
    await onkeyschange();
  }

  /** The row's one button opens its fields; once set up it says Configure, as Disconnect and Verify are inside. */
  function actionOf(entry: AgentEntry) {
    const isConnect = entry.hasKeyField && !entry.isReady;
    return {
      title: isConnect ? translate("jb_connect") : translate("jb_configure"),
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
          {@const toolButton = toolAction(entry)}
          {#if toolButton !== undefined}
            <Button icon={toolButton.icon} onclick={toolButton.run} tooltip={toolButton.tooltip}>{toolButton.title}</Button>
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
              <Link icon={IdeIcon.EXTERNAL} onclick={() => open(entry.setupPage ?? "")} tooltip={entry.setupPage}>
                {#if entry.hasKeyField}
                  {translate("api_key_get")}{:else}{translate("api_server_get")}{/if}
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
            {@const check = checks[entry.agent]}
            <Panel class="row">
              <Button icon={IdeIcon.VERIFY} isEnabled={check !== "pending"} onclick={() => verify(entry)}>{translate("jb_verify")}</Button>
              {#if entry.hasKeyField && entry.isReady}
                <Button icon={IdeIcon.CANCEL} onclick={() => disconnect(entry)}>{translate("jb_disconnect")}</Button>
              {/if}
              {#if check === "pending"}
                <Label class="agent-status">{translate("jb_verifying")}</Label>
              {:else if check !== undefined}
                <Label class={["agent-status", check.isOk ? "verified" : "failed"]}>{check.message}</Label>
              {/if}
            </Panel>
          </Panel>
        </Reveal>
      {/each}
    </Panel>
  </ScrollPane>
</Panel>
