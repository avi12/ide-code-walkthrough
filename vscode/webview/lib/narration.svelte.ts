import {
  buildSentenceTimeline,
  sentenceIndexOfWord,
  type SentenceTimeline,
  skipTarget,
  wordIndexAt
} from "@ide-code-walkthrough/shared/narration";
import type { NarrationView } from "@ide-code-walkthrough/shared/protocol";

const EMPTY_TIMELINE: SentenceTimeline = {
  sentenceWords: [],
  sentenceStarts: []
};

function audioBlobUrl({ audio, mimeType }: NarrationView): string {
  const bytes = Uint8Array.from(atob(audio), character => character.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

/** Plays one narration clip and says which word and sentence are being spoken. */
export class NarrationPlayer {
  isLoaded = $state(false);
  isPlaying = $state(false);
  currentWord = $state(-1);

  readonly #onSentence: (sentence: number) => void;
  #audio: HTMLAudioElement | undefined;
  #url: string | undefined;
  #starts: readonly number[] = [];
  #timeline = EMPTY_TIMELINE;
  #sentence = -1;
  #frame = 0;

  constructor(onSentence: (sentence: number) => void) {
    this.#onSentence = onSentence;
  }

  load(clip: NarrationView): void {
    this.stop();
    this.#url = audioBlobUrl(clip);
    const audio = new Audio(this.#url);
    this.#audio = audio;
    this.#starts = clip.starts;
    this.#timeline = buildSentenceTimeline(clip.spans, clip.starts);
    audio.addEventListener("play", () => this.#tick());
    audio.addEventListener("pause", () => this.#sync());
    audio.addEventListener("ended", () => {
      this.#highlight(-1);
      this.#sync();
    });
    this.isLoaded = true;
  }

  /** Resolves false when the page may not play without a click. */
  async play(): Promise<boolean> {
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

  pause(): void {
    this.#audio?.pause();
  }

  toggle(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      void this.play();
    }
  }

  /** The next sentence, or the one before (the current one restarts when it is well under way). */
  skip(direction: 1 | -1): void {
    const audio = this.#audio;
    if (!audio || this.#timeline.sentenceStarts.length === 0) {
      return;
    }

    const target = skipTarget({
      sentenceStarts: this.#timeline.sentenceStarts,
      now: audio.currentTime * 1000,
      direction
    });
    audio.currentTime = target / 1000;
    this.#highlight(wordIndexAt(this.#starts, target));
  }

  stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#audio?.pause();
    this.#audio = undefined;

    if (this.#url) {
      URL.revokeObjectURL(this.#url);
      this.#url = undefined;
    }

    this.#highlight(-1);
    this.isLoaded = false;
    this.#sync();
  }

  #sync(): void {
    const audio = this.#audio;
    this.isPlaying = audio !== undefined && !audio.paused && !audio.ended;
  }

  #tick(): void {
    const audio = this.#audio;
    if (!audio) {
      return;
    }

    this.#highlight(wordIndexAt(this.#starts, audio.currentTime * 1000));
    this.#sync();

    if (this.isPlaying) {
      this.#frame = requestAnimationFrame(() => this.#tick());
    }
  }

  #highlight(word: number): void {
    this.currentWord = word;
    const sentence = sentenceIndexOfWord(this.#timeline.sentenceWords, word);
    if (sentence !== this.#sentence) {
      this.#sentence = sentence;
      this.#onSentence(sentence);
    }
  }
}
