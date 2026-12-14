<script lang="ts">
  import { ChoiceScope, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { modelButtonLabel, modelOptionLabel } from "@ide-code-walkthrough/shared/chat";
  import { translate } from "@ide-code-walkthrough/shared/i18n";
  import type { ModelOption, ModelView } from "@ide-code-walkthrough/shared/protocol";
  import { tooltip, TreeSelect } from "vscode-svelte/components";
  import type { Option } from "vscode-svelte/components";
  import ButtonIcon from "@/vscode/components/ButtonIcon.svelte";
  import ModelIcon from "@/vscode/components/ModelIcon.svelte";
  import { sendMessage } from "@/vscode/utils/page/host.ts";

  const { model, scope = ChoiceScope.CHAT }: {
    model: ModelView;
    scope?: ChoiceScope;
  } = $props();
  /** The key of the row that adds an agent; no agent's key lacks the space. */
  const ADD_AGENT_KEY = "add-agent";
  const MANAGE_MODELS_KEY = "manage-models";
  type ActionMessage = typeof WalkthroughMessage.ADD_AGENT | typeof WalkthroughMessage.MANAGE_MODELS;
  /** The codicon of each action row, as WebStorm's menu marks its add row. */
  const ACTION_ICONS: ReadonlyMap<string, string> = new Map([
    [ADD_AGENT_KEY, "add"],
    [MANAGE_MODELS_KEY, "settings-gear"]
  ]);
  const ACTION_MESSAGES: ReadonlyMap<string, ActionMessage> = new Map<string, ActionMessage>([
    [ADD_AGENT_KEY, WalkthroughMessage.ADD_AGENT],
    [MANAGE_MODELS_KEY, WalkthroughMessage.MANAGE_MODELS]
  ]);

  // Each agent heads its own models, with a row that leaves the choice to it; an agent with that row alone is a row
  const agentEntries = $derived(
    Object.values(Object.groupBy(model.options, option => option.agent)).map((options = []) => {
      const agentName = options[0]?.agentName ?? "";
      const [only, ...others] = options;
      return only && others.length === 0 && only.model === ""
        ? choiceOf({
          option: only,
          label: agentName
        })
        : {
          label: agentName,
          // The label already names the default model, so these rows have no detail
          options: options.map(option => ({
            value: keyOf(option),
            label: modelOptionLabel(option)
          }))
        };
    })
  );

  /** The rows after the models, which open something instead of picking one. */
  const actionRows = $derived([
    ...(model.canManageModels
      ? [
        {
          value: MANAGE_MODELS_KEY,
          label: translate("picker_manage_models"),
          isAction: true
        }
      ]
      : []),
    ...(model.canAddAgent
      ? [
        {
          value: ADD_AGENT_KEY,
          label: translate("picker_add_agent"),
          isAction: true
        }
      ]
      : [])
  ]);
  const entries = $derived([...agentEntries, ...actionRows]);

  function choiceOf({ option, label }: { option: ModelOption; label: string }) {
    return {
      value: keyOf(option),
      label,
      // An agent that is one model by itself lines up with the models, not with the agents heading theirs
      isRow: true,
      ...(option.defaultName ? { detail: `(${option.defaultName})` } : {})
    };
  }

  /** Names an option however the list is ordered: it changes with the agent that is picked. */
  function keyOf({ agent, model }: ModelOption) {
    return `${agent} ${model}`;
  }

  function optionOf(key: string) {
    return model.options.find(option => keyOf(option) === key);
  }

  function choose(key: string) {
    const action = ACTION_MESSAGES.get(key);
    if (action) {
      sendMessage(action);
      return;
    }

    const option = optionOf(key);
    if (option) {
      sendMessage(WalkthroughMessage.SET_MODEL, {
        agent: option.agent,
        model: option.model,
        scope
      });
    }
  }
</script>

<TreeSelect
  {@attach tooltip({
    text: translate("tooltip_model"),
    fullText: modelButtonLabel(model.current)
  })}
  icon={optionIcon}
  label={translate("picker_model")}
  onselect={choose}
  options={entries}
  search={{
    placeholder: translate("picker_search_models"),
    empty: translate("picker_no_models")
  }}
  value={keyOf(model.current)}
/>

{#snippet optionIcon({ value }: Option)}
  {@const option = optionOf(value)}
  {@const actionIcon = ACTION_ICONS.get(value)}
  {#if actionIcon}
    <ButtonIcon name={actionIcon} />
  {:else if option}
    <ModelIcon badge={option.badge} logo={option.icon === undefined ? undefined : model.icons?.[option.icon]} />
  {/if}
{/snippet}
