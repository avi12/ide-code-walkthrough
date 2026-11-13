// What the model and effort pickers show, worked out from the views the host sends.
import {
  AUTO_AGENT_ID,
  DEFAULT_EFFORT_ID,
  type EffortLevel,
  type EffortView,
  type ModelOption
} from "@ide-code-walkthrough/shared/protocol";

export const isAuto = (option: ModelOption): boolean => option.agent === AUTO_AGENT_ID;

export const isSameOption = (first: ModelOption, second: ModelOption): boolean =>
  first.agent === second.agent && first.model === second.model;

/** The button reads "<agent> · <model>"; inside the menu the agent is the heading, so an entry is just its model. */
export function modelButtonLabel(option: ModelOption): string {
  return isAuto(option) ? option.agentName : `${option.agentName} · ${option.model || "default"}`;
}

export interface ModelRow {
  readonly option: ModelOption;
  /** Set on the first entry of an agent's group, which a heading precedes. */
  readonly heading: string | undefined;
}

/** Auto first, then one group per agent in the order given. */
export function modelRows(options: readonly ModelOption[]): readonly ModelRow[] {
  return options.map((option, index) => {
    const previous = options[index - 1];
    const startsGroup = !isAuto(option) && previous?.agent !== option.agent;
    return {
      option,
      heading: startsGroup ? option.agentName : undefined
    };
  });
}

const DEFAULT_LEVEL: EffortLevel = {
  id: DEFAULT_EFFORT_ID,
  label: "Default effort"
};

/** Highest first, because the menu opens upward and the default then ends up beside the button. */
export const effortMenuLevels = (effort: EffortView): readonly EffortLevel[] => [
  ...[...effort.levels].reverse(),
  DEFAULT_LEVEL
];

export function currentEffortLevel(effort: EffortView): EffortLevel {
  const current = effortMenuLevels(effort).find(level => level.id === effort.current) ?? DEFAULT_LEVEL;
  return current.id === DEFAULT_EFFORT_ID
    ? current
    : {
        ...current,
        label: `${current.label} effort`
      };
}
