import { effortMenuLevels, isSameOption, modelOptionLabel, PICKER_COPY } from "@ide-code-walkthrough/shared/chat";
import { translate } from "@ide-code-walkthrough/shared/i18n";
// The rows of the model and effort quick picks.
import type { EffortView, ModelOption, ModelView } from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";

function currentNote(isCurrent: boolean) {
  return isCurrent ? { description: translate(PICKER_COPY.CURRENT) } : {};
}

/** Each agent's models under its name; the agents with no choice of model share one last group. */
export function modelItems(model: ModelView) {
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

/** One row for each effort level, with the current one marked. */
export function effortItems(effort: EffortView) {
  return effortMenuLevels(effort).map(level => ({
    label: level.label,
    ...currentNote(level.id === effort.current),
    level
  }));
}
