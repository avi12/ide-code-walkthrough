import type { ContextState } from "@ide-code-walkthrough/shared/host";
import { action } from "intellij-svelte/web-apis";

/** The names of the entrypoint files of the actions whose look follows the walkthrough. */
const ACTION_NAME = {
  NEXT: "next",
  PREVIOUS: "previous",
  TOGGLE_IN_EDITOR: "toggle-in-editor"
} as const;

let last: ContextState | undefined;

function setEnabled({ name, isEnabled }: { name: string; isEnabled: boolean }) {
  return isEnabled ? action.enable(name) : action.disable(name);
}

/** Greys Next and Previous at the ends of the walkthrough and checks Show in the Editor; only what changed is sent. */
export function applyContext(state: ContextState) {
  const changes = [
    state.canNext !== last?.canNext &&
      (() =>
        setEnabled({
          name: ACTION_NAME.NEXT,
          isEnabled: state.canNext
        })),
    state.canPrevious !== last?.canPrevious &&
      (() =>
        setEnabled({
          name: ACTION_NAME.PREVIOUS,
          isEnabled: state.canPrevious
        })),
    state.isEditorShown !== last?.isEditorShown &&
      (() =>
        action.setSelected({
          name: ACTION_NAME.TOGGLE_IN_EDITOR,
          isSelected: state.isEditorShown
        }))
  ].filter(change => change !== false);
  last = state;
  for (const change of changes) {
    void change().catch(() => undefined);
  }
}
