<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { themedIconUrl } from "@/jetbrains/src/view/art/icons.ts";
  import { ACCOUNT_ICONS, ACTION_ICONS } from "@/jetbrains/src/view/art/themed-art.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, Link, Panel, Reveal, TextField } from "intellij-svelte/components";
  import { open } from "intellij-svelte/web-apis";
  import type { VerifyResult } from "@ide-code-walkthrough/shared/host";
  import { AgentKind } from "@/jetbrains/src/settings/settings-form.ts";
  import type { AgentEntry, FormValues, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

  import AgentList from "@/jetbrains/entrypoints/shared/settings/AgentList.svelte";
  import AgentRow from "@/jetbrains/entrypoints/shared/settings/AgentRow.svelte";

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
    return entries.toSorted((first, second) => Number(second.isReady) - Number(first.isReady));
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
  const checks = $state<Record<string, VerifyResult | "pending">>({});

  async function verify(entry: AgentEntry) {
    checks[entry.agent] = "pending";
    const result = await form.verify({
      agent: entry.agent,
      typedKey: apiKey
    });
    checks[entry.agent] = result ?? {
      isOk: false,
      message: ""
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
        icon: ACTION_ICONS.CANCEL,
        tooltip: "",
        run: () => stop.abort()
      };
    }

    if (entry.canRemove) {
      return {
        title: translate("jb_remove"),
        icon: ACTION_ICONS.REMOVE,
        tooltip: translate("jb_remove_note"),
        run: () => remove(entry)
      };
    }

    if (entry.canInstall) {
      return {
        title: translate("jb_install"),
        icon: ACTION_ICONS.INSTALL,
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
    const { title, icon } = isConnect
      ? {
        title: translate("jb_connect"),
        icon: ACTION_ICONS.CONNECT
      }
      : {
        title: translate("jb_configure"),
        icon: ACTION_ICONS.CONFIGURE
      };
    return {
      title,
      icon: openAgent === entry.agent ? ACTION_ICONS.COLLAPSE : icon,
      run: () => toggle(entry)
    };
  }
</script>

<AgentList
  agents={tools}
  help={translate("jb_tools_help")}
  searchLabel={translate("jb_search_agents")}
  title={translate("jb_agents")}
>
  {#snippet row(entry, isShown)}
    <AgentRow {entry} {isShown}>
      {@const toolButton = toolAction(entry)}
      {#if toolButton !== undefined}
        <Button iconSrc={themedIconUrl(toolButton.icon)} onclick={toolButton.run} tooltip={toolButton.tooltip}>
          {toolButton.title}
        </Button>
      {/if}
    </AgentRow>
  {/snippet}
</AgentList>

<AgentList
  agents={providers}
  help={translate("jb_providers_help")}
  searchLabel={translate("jb_search_providers")}
  title={translate("jb_providers")}
>
  {#snippet row(entry, isShown)}
    {@const action = actionOf(entry)}
    <AgentRow {entry} {isShown}>
      <Button iconSrc={themedIconUrl(action.icon)} onclick={action.run}>{action.title}</Button>
    </AgentRow>
    <Reveal isOpen={openAgent === entry.agent && isShown}>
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
            <Button iconSrc={themedIconUrl(ACTION_ICONS.SAVE)} onclick={() => saveApiKey(entry)}>{translate("jb_save")}</Button>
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
          <Button
            iconSrc={themedIconUrl(ACTION_ICONS.VERIFY)}
            isEnabled={check !== "pending"}
            onclick={() => verify(entry)}
          >
            {translate("jb_verify")}
          </Button>
          {#if entry.hasKeyField && entry.isReady}
            <Button iconSrc={themedIconUrl(ACCOUNT_ICONS.SIGN_OUT)} onclick={() => disconnect(entry)}>
              {translate("jb_disconnect")}
            </Button>
          {/if}
          {#if check === "pending"}
            <Label class="agent-status">{translate("jb_verifying")}</Label>
          {:else if check !== undefined}
            <Label class={["agent-status", check.isOk ? "verified" : "failed"]}>{check.message}</Label>
          {/if}
        </Panel>
      </Panel>
    </Reveal>
  {/snippet}
</AgentList>
