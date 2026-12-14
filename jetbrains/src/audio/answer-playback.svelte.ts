import type { TurnId } from "@ide-code-walkthrough/shared";
import { AnswerAudio } from "@ide-code-walkthrough/shared/page/answer-audio.svelte.ts";
import type { ClipAudio } from "@ide-code-walkthrough/shared/page/clip-audio.ts";
import type { SendToHost } from "@ide-code-walkthrough/shared/page/step-session.svelte.ts";
import type { AnswerNarrationFailedView, AnswerNarrationView } from "@ide-code-walkthrough/shared/protocol";
import { SvelteMap, SvelteSet } from "svelte/reactivity";

import { type ClipFailureHandler, createNativeClip } from "@/jetbrains/src/audio/native-clip.ts";
import { ClipEventName } from "@/shared/src/page/clip-audio.ts";

/** What a turn's listen button shows. */
export type AnswerState = Readonly<{
  turn: TurnId;
  status: string;
  isPreparing: boolean;
  isPlaying: boolean;
}>;

/** The plain answers read aloud: asks the host for each one's audio, plays it on the IDE's speakers, and says how it goes. */
export class AnswerPlayback {
  readonly #answers = new SvelteMap<TurnId, AnswerAudio>();
  readonly #clips = new SvelteMap<TurnId, ClipAudio>();
  readonly #playing = new SvelteSet<TurnId>();
  readonly #send: SendToHost;
  readonly #onFailure: ClipFailureHandler;

  constructor({ send, onFailure }: { send: SendToHost; onFailure: ClipFailureHandler }) {
    this.#send = send;
    this.#onFailure = onFailure;
  }

  get states() {
    return [...this.#answers.values()].map(
      answer =>
        ({
          turn: answer.turn,
          status: answer.status,
          isPreparing: answer.isRequested && !answer.clip,
          isPlaying: this.#playing.has(answer.turn)
        }) satisfies AnswerState
    );
  }

  /** Plays or pauses the turn's answer; the first press asks the host for its audio. */
  listen(turn: TurnId) {
    const clip = this.#clips.get(turn);
    if (clip) {
      if (clip.paused) {
        void clip.play().catch(() => undefined);
      } else {
        clip.pause();
      }

      return;
    }

    const answer = this.#answers.get(turn) ?? new AnswerAudio(turn, this.#send);
    this.#answers.set(turn, answer);

    if (!answer.isRequested) {
      answer.request();
    }
  }

  showNarration(view: AnswerNarrationView) {
    for (const answer of this.#answers.values()) {
      answer.showNarration(view);
      this.#load(answer);
    }
  }

  showFailure(view: AnswerNarrationFailedView) {
    for (const answer of this.#answers.values()) {
      answer.showFailure(view);
    }
  }

  dispose() {
    for (const clip of this.#clips.values()) {
      clip.dispose();
    }

    this.#clips.clear();
    this.#playing.clear();
  }

  #load(answer: AnswerAudio) {
    const { clip: encoded, turn } = answer;
    const isLoadedAlready = !encoded || this.#clips.has(turn);
    if (isLoadedAlready) {
      return;
    }

    const clip = createNativeClip({
      clip: encoded,
      onFailure: this.#onFailure
    });
    clip.addEventListener(ClipEventName.PLAY, () => this.#playing.add(turn));
    clip.addEventListener(ClipEventName.PAUSE, () => this.#playing.delete(turn));
    clip.addEventListener(ClipEventName.ENDED, () => this.#playing.delete(turn));
    this.#clips.set(turn, clip);
    void clip.play().catch(() => undefined);
  }
}
