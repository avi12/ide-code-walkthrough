// What the model and effort pickers show, worked out from the views the host sends.
import {
  AUTO_AGENT_ID,
  DEFAULT_EFFORT_ID,
  type EffortLevel,
  type EffortView,
  type ModelOption
} from "@ide-code-walkthrough/shared/protocol";

export function isAuto(option: ModelOption) {
  return option.agent === AUTO_AGENT_ID;
}

export function isSameOption({ first, second }: { first: ModelOption; second: ModelOption }) {
  return first.agent === second.agent && first.model === second.model;
}

/** The button reads "<agent> · <model>"; inside the menu the agent is the heading, so an entry is just its model. */
export function modelButtonLabel(option: ModelOption) {
  return isAuto(option) ? option.agentName : `${option.agentName} · ${option.model || "default"}`;
}

export interface ModelRow {
  readonly option: ModelOption;
  /** Set on the first entry of an agent's group, which a heading precedes. */
  readonly heading: string | undefined;
}

/** Auto first, then one group per agent in the order given. */
export function modelRows(options: readonly ModelOption[]) {
  return options.map((option, index) => {
    const previous = options[index - 1];
    const isGroupStart = !isAuto(option) && previous?.agent !== option.agent;
    return {
      option,
      heading: isGroupStart ? option.agentName : undefined
    };
  });
}

const DEFAULT_LEVEL: EffortLevel = {
  id: DEFAULT_EFFORT_ID,
  label: "Default effort"
};

/** Highest first, because the menu opens upward and the default then ends up beside the button. */
export function effortMenuLevels(effort: EffortView) {
  return [...[...effort.levels].reverse(), DEFAULT_LEVEL] satisfies readonly EffortLevel[];
}

export function currentEffortLevel(effort: EffortView) {
  const current = effortMenuLevels(effort).find(level => level.id === effort.current) ?? DEFAULT_LEVEL;
  return (
    current.id === DEFAULT_EFFORT_ID
      ? current
      : {
          ...current,
          label: `${current.label} effort`
        }
  ) satisfies EffortLevel;
}
