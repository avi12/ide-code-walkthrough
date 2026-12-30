// What the model and effort pickers show, worked out from the views the host sends.
import { translate } from "@/shared/src/i18n/index.ts";
import { DEFAULT_EFFORT_ID, type EffortLevel, type EffortView, type ModelOption } from "@/shared/src/protocol/index.ts";

export function isSameOption({ first, second }: { first: ModelOption; second: ModelOption }) {
  return first.agent === second.agent && first.model === second.model;
}

/** Names an option however the list is ordered: it changes with the agent that is picked. */
export function modelOptionKey({ agent, model }: ModelOption) {
  return `${agent} ${model}`;
}

/** The model when one is named, else the agent: the button is narrow, and its icon and menu say whose model it is. */
export function modelButtonLabel(option: ModelOption) {
  return option.modelName || option.agentName;
}

/** A model's row under its agent; the agent's own row leaves the choice to it, and names what that gets. */
export function modelOptionLabel({ modelName, defaultName }: ModelOption) {
  return modelName || [translate("picker_default_model"), defaultName && `(${defaultName})`].filter(Boolean).join(" ");
}

function defaultLevel() {
  return {
    id: DEFAULT_EFFORT_ID,
    label: translate("picker_default_effort")
  } satisfies EffortLevel;
}

/** Highest first, because the menu opens upward and the default then ends up beside the button. */
export function effortMenuLevels(effort: EffortView) {
  return [...effort.levels.toReversed(), defaultLevel()] satisfies readonly EffortLevel[];
}

export function currentEffortLevel(effort: EffortView) {
  const level = effort.levels.find(({ id }) => id === effort.current);
  return (
    level === undefined
      ? defaultLevel()
      : {
          ...level,
          label: translate("picker_effort_level", level.label)
        }
  ) satisfies EffortLevel;
}
