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
    showState: (...args: Parameters<ChatSurface["showState"]>) => line.view?.showState(...args),
    showAnswerNarration: (...args: Parameters<ChatSurface["showAnswerNarration"]>) =>
      line.view?.showAnswerNarration(...args),
    showAnswerNarrationFailed: (...args: Parameters<ChatSurface["showAnswerNarrationFailed"]>) =>
      line.view?.showAnswerNarrationFailed(...args),
    focusPrompt: (...args: Parameters<ChatSurface["focusPrompt"]>) => line.view?.focusPrompt(...args),
    insertPrompt: (...args: Parameters<ChatSurface["insertPrompt"]>) => line.view?.insertPrompt(...args),
    showVoiceTyping: (...args: Parameters<ChatSurface["showVoiceTyping"]>) => line.view?.showVoiceTyping(...args),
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
    showStep: (...args: Parameters<StepSurface["showStep"]>) => line.view?.showStep(...args),
    showNarration: (...args: Parameters<StepSurface["showNarration"]>) => line.view?.showNarration(...args),
    showNarrationFailed: (...args: Parameters<StepSurface["showNarrationFailed"]>) =>
      line.view?.showNarrationFailed(...args),
    showClip() {
      // The IDE's speakers play the clips in the views themselves, so no host reports where one is
    },
    focusReply: () => line.view?.focusReply()
  } satisfies StepSurface & { attach: unknown };
}

/** The step card line of the host; see `createStepPort`. */
export type StepPort = ReturnType<typeof createStepPort>;
