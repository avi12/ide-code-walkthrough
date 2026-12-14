import { PICKER_COPY } from "@ide-code-walkthrough/shared/chat";
// The model and effort choices in VS Code's quick pick, for the extension host.
import { translate } from "@ide-code-walkthrough/shared/i18n";
import { WalkthroughMessage } from "@ide-code-walkthrough/shared/protocol";
import type { ChoiceScope, EffortView, ModelView, WebviewMessage } from "@ide-code-walkthrough/shared/protocol";
import * as vscode from "vscode";

import { effortItems, modelItems } from "@/vscode/utils/native/pick-items.ts";

/** Hands the host a message, as a page would. */
export type Send = (message: WebviewMessage) => void;

/** What a surface sends before the host it reports to is built: nothing can have been asked yet. */
export function askNoHost() {
  // Nothing is asked of the host before it is built
}

/** Asks for a model in a quick pick and sends the choice. */
export async function pickModel({ model, send, scope }: { model: ModelView | null; send: Send; scope: ChoiceScope }) {
  if (model === null) {
    return;
  }

  const chosen = await vscode.window.showQuickPick(
    modelItems({
      model,
      separatorKind: vscode.QuickPickItemKind.Separator
    }),
    { title: translate(PICKER_COPY.MODEL) }
  );
  if (chosen?.option) {
    send({
      type: WalkthroughMessage.SET_MODEL,
      agent: chosen.option.agent,
      model: chosen.option.model,
      scope
    });
  }
}

/** Asks for an effort level in a quick pick and sends the choice. */
export async function pickEffort({
  effort,
  send,
  scope
}: {
  effort: EffortView | null;
  send: Send;
  scope: ChoiceScope;
}) {
  if (effort === null) {
    return;
  }

  const chosen = await vscode.window.showQuickPick(effortItems(effort), { title: translate(PICKER_COPY.EFFORT) });
  if (chosen) {
    send({
      type: WalkthroughMessage.SET_EFFORT,
      effort: chosen.level.id,
      scope
    });
  }
}
