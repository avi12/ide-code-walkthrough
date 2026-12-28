import type { ContextState } from "@ide-code-walkthrough/shared/host";
import { action } from "intellij-svelte/web-apis";

/** The names of the entrypoint files of the actions whose look follows the walkthrough. */
const ACTION_NAME = {
  NEXT: "next",
  PREVIOUS: "previous",
  TOGGLE_IN_EDITOR: "toggle-in-editor"
} as const;

let last: ContextState | undefined;

function send(change: Promise<unknown>) {
  void change.catch(() => undefined);
}

function setEnabled({ name, isEnabled }: { name: string; isEnabled: boolean }) {
  send(isEnabled ? action.enable(name) : action.disable(name));
}

/** Greys Next and Previous at the ends of the walkthrough and checks Show in the Editor; only what changed is sent. */
export function applyContext(state: ContextState) {
  const before = last;
  last = state;

  if (state.canNext !== before?.canNext) {
    setEnabled({
      name: ACTION_NAME.NEXT,
      isEnabled: state.canNext
    });
  }

  if (state.canPrevious !== before?.canPrevious) {
    setEnabled({
      name: ACTION_NAME.PREVIOUS,
      isEnabled: state.canPrevious
    });
  }

  if (state.isEditorShown !== before?.isEditorShown) {
    send(
      action.setSelected({
        name: ACTION_NAME.TOGGLE_IN_EDITOR,
        isSelected: state.isEditorShown
      })
    );
  }
}
