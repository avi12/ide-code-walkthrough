import type { ChatSurface, StepSurface } from "@ide-code-walkthrough/shared/host/webview";

/** A host's line to a view that comes and goes: updates reach the view shown now, and are dropped while there is none. */
function attached<Surface extends object>() {
  let current: Surface | undefined;
  return {
    get view() {
      return current;
    },
    attach(view: Surface) {
      current = view;
      return () => {
        if (current === view) {
          current = undefined;
        }
      };
    }
  };
}

/**
 * The chat for the host, which lives as long as the plugin: the chat component attaches while it is shown. A chat that
 * has just opened asks for its state itself, so what came while it was away is not kept.
 */
export function createChatPort() {
  const line = attached<Omit<ChatSurface, "showClip">>();
  return {
    /** Starts delivering to `view`; the returned function stops it, unless another view attached since. */
    attach: line.attach,
    showState: view => line.view?.showState(view),
    showAnswerNarration: view => line.view?.showAnswerNarration(view),
    showAnswerNarrationFailed: view => line.view?.showAnswerNarrationFailed(view),
    focusPrompt: view => line.view?.focusPrompt(view),
    insertPrompt: view => line.view?.insertPrompt(view),
    showVoiceTyping: view => line.view?.showVoiceTyping(view),
    showClip() {
      // The IDE's speakers play the clips in the views themselves, so no host reports where one is
    }
  } satisfies ChatSurface & { attach: unknown };
}

/** The chat line of the host; see `createChatPort`. */
export type ChatPort = ReturnType<typeof createChatPort>;

/** The step card for the host: the card component attaches while it is shown, and asks for the step when it does. */
export function createStepPort() {
  const line = attached<Omit<StepSurface, "showClip">>();
  return {
    /** Starts delivering to `view`; the returned function stops it, unless another view attached since. */
    attach: line.attach,
    showStep: view => line.view?.showStep(view),
    showNarration: view => line.view?.showNarration(view),
    showNarrationFailed: view => line.view?.showNarrationFailed(view),
    showClip() {
      // The IDE's speakers play the clips in the views themselves, so no host reports where one is
    },
    focusReply: () => line.view?.focusReply()
  } satisfies StepSurface & { attach: unknown };
}

/** The step card line of the host; see `createStepPort`. */
export type StepPort = ReturnType<typeof createStepPort>;
