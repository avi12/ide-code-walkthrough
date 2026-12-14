import { effortMenuLevels, isSameOption, modelOptionLabel } from "@ide-code-walkthrough/shared/chat";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { agoText } from "@ide-code-walkthrough/shared/page/text.ts";
// What the rows of the plugin's popups show, and what pressing each one sends to the host.
import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type {
  ChoiceScope,
  EffortView,
  ModelOption,
  ModelView,
  RecentView,
  WebviewMessage
} from "@ide-code-walkthrough/shared/protocol";

import type { Icons } from "@/jetbrains/src/view/art/icons.ts";

export interface RecentRow {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  readonly iconSrc: string;
  readonly press: WebviewMessage;
  readonly remove: WebviewMessage;
}

/** The recent chats as the rows of their popup. */
export function recentRows({
  recents,
  now,
  model,
  icons
}: {
  recents: readonly RecentView[];
  now: number;
  model: ModelView | null;
  icons: Icons;
}) {
  return recents.map(recent => ({
    key: recent.id,
    title: recent.title,
    detail: [
      recent.agentName,
      agoText({
        time: recent.updatedAt,
        now
      })
    ]
      .filter(Boolean)
      .join(" \u00b7 "),
    // A chat names only its agent, whose own row among the models has its picture
    iconSrc: icons.model(
      model?.options.find(option => option.model === "" && option.agentName === recent.agentName),
      model?.icons
    ),
    press: {
      type: WalkthroughMessage.OPEN_RECENT,
      id: recent.id
    },
    remove: {
      type: WalkthroughMessage.DELETE_RECENT,
      id: recent.id
    }
  })) satisfies readonly RecentRow[];
}

export interface ModelNode {
  readonly id: string;
  readonly isExpanded?: boolean;
  readonly children?: readonly ModelNode[];
}

/** Where a row of the model menu sits: an agent at the top, one of its models under it, or an action. */
export const ModelRowKind = {
  AGENT: "agent",
  MODEL: "model",
  ACTION: "action"
} as const;
export type ModelRowKind = (typeof ModelRowKind)[keyof typeof ModelRowKind];

interface ModelRow {
  readonly kind: ModelRowKind;
  readonly title: string;
  readonly iconSrc?: string;
  readonly isChecked: boolean;
  /** What choosing the row sends; a group's row only opens and closes. */
  readonly press?: WebviewMessage;
}

/** One top row of the model menu, with the rows it and its children show, by id. */
interface MenuEntry {
  readonly node: ModelNode;
  readonly rows: readonly (readonly [id: string, row: ModelRow])[];
}

/**
 * The model menu: each agent heads its own models, and an agent with only its own row is that row. A search keeps
 * the rows whose agent or model has the words, all groups open.
 */
export function modelMenu({
  model,
  icons,
  query,
  scope
}: {
  model: ModelView;
  icons: Icons;
  query: string;
  scope: ChoiceScope;
}) {
  const words = query.trim().toLowerCase();

  function leaf({ option, title, kind }: { option: ModelOption; title: string; kind: ModelRowKind }) {
    const id = `${option.agent}/${option.model}`;
    const row: ModelRow = {
      kind,
      title,
      iconSrc: icons.model(option, model.icons),
      isChecked: isSameOption({
        first: option,
        second: model.current
      }),
      press: {
        type: WalkthroughMessage.SET_MODEL,
        agent: option.agent,
        model: option.model,
        scope
      }
    };
    const entry: MenuEntry = {
      node: {
        id
      },
      rows: [[id, row]]
    };
    return entry;
  }

  function agentEntries(agent: ModelOption["agent"]) {
    const options = model.options.filter(option => option.agent === agent);
    const matches = options.filter(option =>
      `${option.agentName} ${modelOptionLabel(option)}`.toLowerCase().includes(words)
    );
    const [first] = options;
    if (!first || matches.length === 0) {
      return [];
    }

    if (options.length === 1 && first.model === "") {
      return [
        leaf({
          option: first,
          title: first.agentName,
          kind: ModelRowKind.AGENT
        })
      ];
    }

    // The tree keeps what the user opened by id, so each search has ids of its own and opens its groups
    const id = `${first.agent}?${words}`;
    const leaves = matches.map(option =>
      leaf({
        option,
        title: modelOptionLabel(option),
        kind: ModelRowKind.MODEL
      })
    );
    const group: ModelRow = {
      kind: ModelRowKind.AGENT,
      title: first.agentName,
      isChecked: false
    };
    const entry: MenuEntry = {
      node: {
        id,
        isExpanded: words !== "" || first.agent === model.current.agent,
        children: leaves.map(child => child.node)
      },
      rows: [[id, group], ...leaves.flatMap(child => child.rows)]
    };
    return [entry];
  }

  function addAgentEntries() {
    if (!model.canAddAgent || words !== "") {
      return [];
    }

    const id = "add-agent";
    const row: ModelRow = {
      kind: ModelRowKind.ACTION,
      title: translate("picker_add_agent"),
      isChecked: false,
      press: {
        type: WalkthroughMessage.ADD_AGENT
      }
    };
    const entry: MenuEntry = {
      node: {
        id
      },
      rows: [[id, row]]
    };
    return [entry];
  }

  const agents = [...new Set(model.options.map(option => option.agent))];
  const entries = [...agents.flatMap(agentEntries), ...addAgentEntries()];
  return {
    nodes: entries.map(entry => entry.node),
    rows: new Map(entries.flatMap(entry => entry.rows)),
    currentId: `${model.current.agent}/${model.current.model}`
  };
}

/** The effort drop-down's rows, each with what choosing it sends. */
export function effortRows({ effort, icons, scope }: { effort: EffortView; icons: Icons; scope: ChoiceScope }) {
  return effortMenuLevels(effort).map(level => ({
    id: level.id,
    text: level.label,
    iconSrc: icons.effort(level.id),
    press: {
      type: WalkthroughMessage.SET_EFFORT,
      effort: level.id,
      scope
    } satisfies WebviewMessage
  }));
}
