// The model and effort choices in VS Code's quick pick, for the extension host.
import { effortMenuLevels, isSameOption, modelOptionLabel, PICKER_COPY } from "@ide-code-walkthrough/shared/chat";
import { translate } from "@ide-code-walkthrough/shared/i18n";
import type { MessageKey } from "@ide-code-walkthrough/shared/i18n";
import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type {
  ChoiceScope,
  EffortView,
  ModelOption,
  ModelView,
  WebviewMessage
} from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";

/** Hands the host a message, as a page would. */
export type Send = (message: WebviewMessage) => void;

/** What a surface sends before the host it reports to is built: nothing can have been asked yet. */
export function askNoHost() {}

/** A button that opens a page. Made as it is shown: the language is known only once the extension runs. */
export function linkButton(tooltip: MessageKey) {
  return {
    iconPath: new vscode.ThemeIcon("link-external"),
    tooltip: translate(tooltip)
  } satisfies vscode.QuickInputButton;
}

function currentNote(isCurrent: boolean) {
  return isCurrent ? { description: translate(PICKER_COPY.CURRENT) } : {};
}

/** Each agent's models under its name; the agents with no choice of model share one last group. */
function modelItems(model: ModelView) {
  function separator(label: string) {
    return {
      label,
      kind: vscode.QuickPickItemKind.Separator,
      option: undefined
    };
  }

  function item({ option, label }: { option: ModelOption; label: string }) {
    return {
      label,
      ...currentNote(
        isSameOption({
          first: option,
          second: model.current
        })
      ),
      option
    };
  }

  const groups = [...Map.groupBy(model.options, option => option.agent).values()];
  const grouped = groups
    .filter(options => options.length > 1)
    .flatMap(options => [
      separator(options[0]?.agentName ?? ""),
      ...options.map(option =>
        item({
          option,
          label: modelOptionLabel(option)
        })
      )
    ]);
  const single = groups
    .filter(options => options.length === 1)
    .flat()
    .map(option =>
      item({
        option,
        label: option.agentName
      })
    );
  const others = single.length > 0 ? [separator(translate(PICKER_COPY.OTHER_AGENTS)), ...single] : [];
  return [...grouped, ...others];
}

/** Asks for a model in a quick pick and sends the choice; with no models to pick from, nothing. */
export async function pickModel({
  model,
  send,
  scope
}: {
  model: ModelView | null | undefined;
  send: Send;
  scope: ChoiceScope;
}) {
  if (!model) {
    return;
  }

  const chosen = await vscode.window.showQuickPick(modelItems(model), { title: translate(PICKER_COPY.MODEL) });
  if (chosen?.option) {
    send({
      type: WalkthroughMessage.SET_MODEL,
      agent: chosen.option.agent,
      model: chosen.option.model,
      scope
    });
  }
}

/** Asks for an effort level in a quick pick and sends the choice; with no levels to pick from, nothing. */
export async function pickEffort({
  effort,
  send,
  scope
}: {
  effort: EffortView | null | undefined;
  send: Send;
  scope: ChoiceScope;
}) {
  if (!effort) {
    return;
  }

  const items = effortMenuLevels(effort).map(level => ({
    label: level.label,
    ...currentNote(level.id === effort.current),
    level
  }));
  const chosen = await vscode.window.showQuickPick(items, { title: translate(PICKER_COPY.EFFORT) });
  if (chosen) {
    send({
      type: WalkthroughMessage.SET_EFFORT,
      effort: chosen.level.id,
      scope
    });
  }
}
