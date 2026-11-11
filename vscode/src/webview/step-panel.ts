import type { StepHostMessage } from "@ide-code-walkthrough/shared/protocol";
import type { ChatViewProvider } from "./chat-view-provider.ts";

/** The step's explanation, shown as a card in the chat view; remembers the step so a reloaded page gets it back. */
export class StepPanel {
  readonly #chat: ChatViewProvider;
  #lastStep: StepHostMessage | undefined;

  constructor(chat: ChatViewProvider) {
    this.#chat = chat;
  }

  post(message: StepHostMessage): void {
    if (message.type === "step") {
      this.#lastStep = message;
    }
    this.#chat.post(message);
  }

  /** Sends the current step again, for a page that has just (re)loaded. */
  resend(): void {
    if (this.#lastStep !== undefined) {
      this.#chat.post(this.#lastStep);
    }
  }

  /** The walkthrough ended: forget the step (the page drops the card when the chat state has no cursor). */
  close(): void {
    this.#lastStep = undefined;
  }
}
