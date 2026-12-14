import { translate } from "@/shared/src/i18n/index.ts";
import type { TurnId } from "@/shared/src/index.ts";
import type { AnswerNarrationFailedView, AnswerNarrationView, ChatHostMessage } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

import type { SendToHost } from "./step-session.svelte.ts";

/** Asks the host for the audio of one plain answer and keeps what came of it; whoever shows it plays `source`. */
export class AnswerAudio {
  source = $state<string>();
  status = $state("");
  isRequested = $state(false);
  /** The clip as the host sent it, for a host that plays it without a URL. */
  clip = $state<{
    readonly audio: string;
    readonly mimeType: string;
  }>();
  readonly turn: TurnId;
  readonly #send: SendToHost;

  constructor(turn: TurnId, send: SendToHost) {
    this.turn = turn;
    this.#send = send;
  }

  request() {
    this.isRequested = true;
    this.status = translate("voice_preparing");
    this.#send({
      type: WalkthroughMessage.NARRATE_ANSWER,
      turn: this.turn
    });
  }

  /** The chat page's line: each message of the union is one of the updates below. */
  receive(message: ChatHostMessage) {
    if (message.type === WalkthroughMessage.ANSWER_NARRATION) {
      this.showNarration(message.data);
    }

    if (message.type === WalkthroughMessage.ANSWER_NARRATION_FAILED) {
      this.showFailure(message.data);
    }
  }

  showNarration(view: AnswerNarrationView) {
    if (view.turn !== this.turn) {
      return;
    }

    this.clip = {
      audio: view.audio,
      mimeType: view.mimeType
    };
    this.source = `data:${view.mimeType};base64,${view.audio}`;
    this.status = "";
  }

  showFailure(view: AnswerNarrationFailedView) {
    if (view.turn !== this.turn) {
      return;
    }

    this.isRequested = false;
    this.status = view.message;
  }
}

export { LISTEN_LABELS } from "@/shared/src/chat/index.ts";
