import { translate } from "@/shared/src/i18n/index.ts";
import type {
  NarrationFailedView,
  NarrationView,
  StepHostMessage,
  StepKey,
  StepView,
  SubtitleSpan,
  WebviewMessage
} from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

import type { ClipHost } from "./clip-audio.ts";
import { NarrationPlayer } from "./narration.svelte.ts";

/** Where a step card's messages go: the page's host, or whatever a native host passes. */
export type SendToHost = (message: WebviewMessage) => unknown;

/** What a step card knows about the step it shows and its narration; `receive` takes the host's messages. */
export class StepSession {
  step = $state<StepView>();
  status = $state<string>();
  spans = $state<readonly SubtitleSpan[]>();
  /** From the press of play until the voice is heard or says why not, which is when the button shows it is at work. */
  isPreparing = $state(false);
  readonly player: NarrationPlayer;
  readonly #send: SendToHost;

  #currentKey: StepKey | undefined;

  /**
   * A host brings where the card's messages go and where the clip's audio comes from: the page's, or a native one.
   * `shownKey` is the step an earlier card showed, which does not start playing again in this one.
   */
  constructor({ send, clipHost, shownKey }: { send: SendToHost; clipHost: ClipHost; shownKey?: StepKey | undefined }) {
    this.#send = send;
    this.#currentKey = shownKey;
    this.player = new NarrationPlayer(
      sentence =>
        send({
          type: WalkthroughMessage.NARRATION_FOCUS,
          sentence
        }),
      clipHost
    );
  }

  async togglePlay() {
    if (this.player.isPlaying) {
      this.player.pause();
    } else if (this.player.isLoaded) {
      await this.player.play();
    } else {
      this.#requestNarration();
    }
  }

  /** The card page's line: each message of the union is one of the updates below. */
  async receive(message: StepHostMessage) {
    switch (message.type) {
      case WalkthroughMessage.STEP:
        this.showStep(message.data);
        return;
      case WalkthroughMessage.NARRATION:
        await this.playNarration(message.data);
        return;
      case WalkthroughMessage.NARRATION_FAILED:
        this.failNarration(message.data);
        return;
      case WalkthroughMessage.CLIP_STATE:
      case WalkthroughMessage.FOCUS_REPLY:
        return;
    }
  }

  showStep(next: StepView) {
    const isNewStep = next.key !== this.#currentKey;
    if (isNewStep) {
      this.#currentKey = next.key;
      this.player.stop();
      this.isPreparing = false;
      this.spans = undefined;
      this.status = undefined;
    }

    this.step = next;

    if (isNewStep && next.isAutoPlay && next.isNarrationEnabled) {
      this.#requestNarration();
    }
  }

  async playNarration(view: NarrationView) {
    if (view.key !== this.#currentKey) {
      return;
    }

    this.status = undefined;
    this.player.load(view);
    this.spans = view.spans;
    const isPlaying = await this.player.play();
    // Another step may have been shown while the clip was starting, and what follows would be about the old one
    if (view.key !== this.#currentKey) {
      return;
    }

    this.isPreparing = false;

    if (!isPlaying) {
      this.status = translate("step_press_play");
    }
  }

  failNarration(view: NarrationFailedView) {
    if (view.key !== this.#currentKey) {
      return;
    }

    this.isPreparing = false;
    this.status = view.message;
  }

  #requestNarration() {
    if (this.isPreparing) {
      return;
    }

    this.isPreparing = true;
    this.status = translate("voice_preparing");
    this.#send({ type: WalkthroughMessage.NARRATE });
  }
}
