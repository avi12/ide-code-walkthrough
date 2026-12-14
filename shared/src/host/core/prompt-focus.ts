import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { FocusPromptView } from "@/shared/src/protocol/index.ts";

const PENDING_FOCUS_MS = 5000;

/**
 * Puts the cursor in the chat's prompt, and holds the request for a short while for a page that is still loading;
 * `resend` hands it to the page once that is ready.
 */
export function createPromptFocus(chat: HostPorts["chat"]) {
  let pending: FocusPromptView | undefined;
  return {
    focus(message: FocusPromptView) {
      pending = message;
      setTimeout(() => {
        if (pending === message) {
          pending = undefined;
        }
      }, PENDING_FOCUS_MS).unref();
      chat.focusPrompt(message);
    },
    resend() {
      const held = pending;
      pending = undefined;

      if (held !== undefined) {
        chat.focusPrompt(held);
      }
    }
  };
}
