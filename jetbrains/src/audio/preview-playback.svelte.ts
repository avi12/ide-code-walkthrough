import type { ClipAudio } from "@ide-code-walkthrough/shared/page/clip-audio.ts";

import { createNativeClip } from "@/jetbrains/src/audio/native-clip.ts";
import { ClipEventName } from "@/shared/src/page/clip-audio.ts";

/** Whether the sample is being heard after each thing its clip tells. */
const PLAYING_AFTER = [
  [ClipEventName.PLAY, true],
  [ClipEventName.PAUSE, false],
  [ClipEventName.ENDED, false]
] as const;

/**
 * The sample of a voice on the IDE's speakers. It is heard because somebody asked for it, and its buttons only show how it
 * goes: a page that is drawn anew, as a hot swap does, plays nothing.
 */
export class PreviewPlayback {
  isPlaying = $state(false);
  #clip: ClipAudio | undefined;
  #sound = "";

  /** How far into the clip the listener is. */
  get seconds() {
    return this.#clip?.currentTime ?? 0;
  }

  get isEnded() {
    return this.#clip?.ended ?? false;
  }

  /** Plays a sound from its start, as a clip of its own: a new speaker line holds nothing of an old one to play first. */
  start(sound: string) {
    this.stop();
    const clip = createNativeClip({ audio: sound });
    this.#clip = clip;
    this.#sound = sound;
    for (const [event, isPlaying] of PLAYING_AFTER) {
      clip.addEventListener(event, () => {
        if (this.#clip === clip) {
          this.isPlaying = isPlaying;
        }
      });
    }
    void clip.play().catch(() => undefined);
  }

  /** Plays the same sound again, whether it was playing, paused or done. */
  restart() {
    this.start(this.#sound);
  }

  toggle() {
    if (this.#clip?.paused) {
      void this.#clip.play().catch(() => undefined);
    } else {
      this.#clip?.pause();
    }
  }

  stop() {
    this.#clip?.dispose();
    this.#clip = undefined;
    this.isPlaying = false;
  }
}
