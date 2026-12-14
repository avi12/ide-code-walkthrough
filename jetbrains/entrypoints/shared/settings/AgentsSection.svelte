<script lang="ts">
  import { IdeIcon } from "@/jetbrains/src/view/art/ide-icons.ts";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import { Button, Label, List, Panel, Reveal, TextField } from "intellij-svelte/components";
  import type { AgentEntry, FormValues, SettingsForm } from "#core";

  import SectionHeader from "@/jetbrains/entrypoints/shared/settings/SectionHeader.svelte";

  // The agents there are, and the key and address of the one picked in the list
  const { form, agents, baseUrls, onbaseurl, onkeyschange }: {
    form: SettingsForm;
    agents: readonly AgentEntry[];
    baseUrls: FormValues["baseUrls"];
    onbaseurl: (choice: Parameters<SettingsForm["chooseBaseUrl"]>[0]) => Promise<void>;
    onkeyschange: () => Promise<void>;
  } = $props();

  let agentIndex = $state(0);
  let apiKey = $state("");
  const chosen = $derived(agents[agentIndex]);

  function pickListed(index: number) {
    const isOther = index >= 0 && index !== agentIndex;
    if (isOther) {
      apiKey = "";
      agentIndex = index;
    }
  }

  async function pickBaseUrl(address: string) {
    if (chosen) {
      await onbaseurl({
        agent: chosen.agent,
        address
      });
    }
  }

  async function saveApiKey() {
    if (chosen) {
      await form.saveApiKey({
        providerId: chosen.agent,
        key: apiKey
      });
      apiKey = "";
      await onkeyschange();
    }
  }

  async function clearApiKey() {
    if (chosen) {
      await form.clearApiKey(chosen.agent);
      await onkeyschange();
    }
  }
</script>

<SectionHeader>{translate("jb_agents")}</SectionHeader>
<Panel class="indented">
  <Label class="help">{translate("jb_pick_agent")}</Label>
  <List
    class="agents"
    items={agents.map(entry => entry.label)}
    label={translate("jb_agents")}
    onselect={({ selectedIndex }) => pickListed(selectedIndex)}
    selectedIndex={agentIndex}
  />
  <Label class="help">{chosen?.note ?? ""}</Label>
  <Reveal isOpen={chosen?.hasKeyField ?? false}>
    <Panel class="row">
      <Label class="name">{translate("jb_api_key")}:</Label>
      <TextField class="field" isPassword label={translate("jb_api_key")} onsubmit={saveApiKey} bind:value={apiKey} />
      <Button icon={IdeIcon.SAVE} onclick={saveApiKey}>{translate("jb_save")}</Button>
      <Button icon={IdeIcon.DELETE} onclick={clearApiKey}>{translate("jb_clear")}</Button>
    </Panel>
  </Reveal>
  <Reveal isOpen={chosen?.fallbackBaseUrl !== undefined}>
    <Panel class="row">
      <Label class="name">{translate("jb_base_url")}:</Label>
      <TextField
        class="field"
        label={translate("jb_base_url")}
        oninput={({ value }) => pickBaseUrl(value)}
        placeholder={chosen?.fallbackBaseUrl ?? ""}
        value={(chosen && baseUrls[chosen.agent]) ?? ""}
      />
    </Panel>
  </Reveal>
</Panel>
