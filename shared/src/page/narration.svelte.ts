import {
  buildSentenceTimeline,
  sentenceIndexOfWord,
  type SentenceTimeline,
  skipTarget,
  wordIndexAt
} from "@/shared/src/narration/index.ts";
import type { NarrationView } from "@/shared/src/protocol/index.ts";
import { MILLISECONDS_PER_SECOND } from "@/shared/src/time.ts";

import type { ClipAudio, ClipHost } from "./clip-audio.ts";

const EMPTY_TIMELINE: SentenceTimeline = {
  sentenceWords: [],
  sentenceStarts: []
};

/** Plays one narration clip and says which word and sentence are being spoken. */
export class NarrationPlayer {
  isLoaded = $state(false);
  isPlaying = $state(false);
  currentWord = $state(-1);

  readonly #onSentence: (sentence: number) => void;
  readonly #host: ClipHost;
  #audio: ClipAudio | undefined;
  #starts: readonly number[] = [];
  #timeline = EMPTY_TIMELINE;
  #sentence = -1;
  #frame = 0;

  constructor(onSentence: (sentence: number) => void, host: ClipHost) {
    this.#onSentence = onSentence;
    this.#host = host;
  }

  load(clip: NarrationView) {
    this.stop();
    const audio = this.#host.createClip(clip);
    this.#audio = audio;
    this.#starts = clip.starts;
    this.#timeline = buildSentenceTimeline({
      spans: clip.spans,
      wordStarts: clip.starts
    });
    audio.addEventListener("play", () => this.#tick());
    audio.addEventListener("pause", () => this.#sync());
    audio.addEventListener("ended", () => {
      this.#highlight(-1);
      this.#sync();
    });
    this.isLoaded = true;
  }

  /** Resolves false when the page may not play without a click. */
  async play() {
    if (!this.#audio) {
      return false;
    }

    try {
      await this.#audio.play();
      return true;
    } catch {
      return false;
    } finally {
      this.#sync();
    }
  }

  pause() {
    this.#audio?.pause();
  }

  /** The next sentence, or the one before (the current one restarts when it is well under way). */
  skip(direction: 1 | -1) {
    const audio = this.#audio;
    if (!audio || this.#timeline.sentenceStarts.length === 0) {
      return;
    }

    const target = skipTarget({
      sentenceStarts: this.#timeline.sentenceStarts,
      now: audio.currentTime * MILLISECONDS_PER_SECOND,
      direction
    });
    audio.currentTime = target / MILLISECONDS_PER_SECOND;
    this.#highlight(
      wordIndexAt({
        starts: this.#starts,
        milliseconds: target
      })
    );
  }

  stop() {
    this.#host.cancelFrame(this.#frame);
    this.#audio?.dispose();
    this.#audio = undefined;

    this.#highlight(-1);
    this.isLoaded = false;
    this.#sync();
  }

  #sync() {
    const audio = this.#audio;
    this.isPlaying = audio !== undefined && !audio.paused && !audio.ended;
  }

  #tick() {
    const audio = this.#audio;
    // A frame asked for while playing can arrive after the clip ended, and would light its last word again for a
    // moment after the end cleared it
    if (!audio || audio.ended) {
      return;
    }

    this.#highlight(
      wordIndexAt({
        starts: this.#starts,
        milliseconds: audio.currentTime * MILLISECONDS_PER_SECOND
      })
    );
    this.#sync();

    if (this.isPlaying) {
      this.#frame = this.#host.requestFrame(() => this.#tick());
    }
  }

  #highlight(word: number) {
    this.currentWord = word;
    const sentence = sentenceIndexOfWord({
      sentenceWords: this.#timeline.sentenceWords,
      wordIndex: word
    });
    if (sentence !== this.#sentence) {
      this.#sentence = sentence;
      this.#onSentence(sentence);
    }
  }
}
