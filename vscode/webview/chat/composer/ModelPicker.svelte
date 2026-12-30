<script lang="ts">
  import { AGENT_DEFAULT_MODEL, ChoiceScope, WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
  import { modelButtonLabel, modelOptionKey, modelOptionLabel } from "@ide-code-walkthrough/shared/chat";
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
  // Each agent heads its own models, with a row that leaves the choice to it; an agent with that row alone is a row
  const agentEntries = $derived(
    Object.values(Object.groupBy(model.options, option => option.agent)).map((options = []) => {
      const [only, ...others] = options;
      const agentName = only?.agentName ?? "";
      return only && others.length === 0 && only.model === AGENT_DEFAULT_MODEL
        ? choiceOf({
          option: only,
          label: agentName
        })
        : {
          label: agentName,
          // The label already names the default model, so these rows have no detail
          options: options.map(option => ({
            value: modelOptionKey(option),
            label: modelOptionLabel(option)
          }))
        };
    })
  );

  /** The rows after the models, which open something instead of picking one; no model's key lacks the space. */
  const actions = $derived(
    [
      {
        key: "manage-models",
        isOffered: model.canManageModels,
        label: translate("picker_manage_models"),
        icon: "settings-gear",
        message: WalkthroughMessage.MANAGE_MODELS
      },
      {
        key: "add-agent",
        isOffered: model.canAddAgent,
        label: translate("picker_add_agent"),
        icon: "add",
        message: WalkthroughMessage.ADD_AGENT
      }
    ].filter(({ isOffered }) => isOffered)
  );
  const entries = $derived([
    ...agentEntries,
    ...actions.map(({ key, label }) => ({
      value: key,
      label,
      isAction: true
    }))
  ]);

  function choiceOf({ option, label }: { option: ModelOption; label: string }) {
    return {
      value: modelOptionKey(option),
      label,
      // An agent that is one model by itself lines up with the models, not with the agents heading theirs
      isRow: true,
      ...(option.defaultName ? { detail: `(${option.defaultName})` } : {})
    };
  }

  function optionOf(key: string) {
    return model.options.find(option => modelOptionKey(option) === key);
  }

  function actionOf(key: string) {
    return actions.find(action => action.key === key);
  }

  function choose(key: string) {
    const action = actionOf(key);
    if (action) {
      sendMessage(action.message);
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
  value={modelOptionKey(model.current)}
/>

{#snippet optionIcon({ value }: Option)}
  {const option = $derived(optionOf(value))}
  {const action = $derived(actionOf(value))}
  {#if action}
    <ButtonIcon name={action.icon} />
  {:else if option}
    <ModelIcon badge={option.badge} logo={option.icon === undefined ? undefined : model.icons?.[option.icon]} />
  {/if}
{/snippet}
