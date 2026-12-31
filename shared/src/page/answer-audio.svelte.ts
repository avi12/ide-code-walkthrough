import { translate } from "@/shared/src/i18n/index.ts";
import type { TurnId } from "@/shared/src/index.ts";
import type { AnswerNarrationFailedView, AnswerNarrationView } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

import type { SendToHost } from "./step-session.svelte.ts";

/** Asks the host for the audio of one plain answer and keeps what came of it; whoever shows it plays `clip`. */
export class AnswerAudio {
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

  /** Whether the host was asked for the audio and has not answered yet. */
  get isPreparing() {
    return this.isRequested && !this.clip;
  }

  request() {
    this.clip = undefined;
    this.isRequested = true;
    this.status = translate("voice_preparing");
    this.#send({
      type: WalkthroughMessage.NARRATE_ANSWER,
      turn: this.turn
    });
  }

  showNarration(view: AnswerNarrationView) {
    if (view.turn !== this.turn) {
      return;
    }

    this.clip = {
      audio: view.audio,
      mimeType: view.mimeType
    };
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
