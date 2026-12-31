import { translate } from "@ide-code-walkthrough/shared/i18n";

import { PreviewPlayback } from "@/jetbrains/src/audio/preview-playback.svelte.ts";
import { PreviewKind } from "@/jetbrains/src/settings/settings-form.ts";
import type { Preview, SettingsForm } from "@/jetbrains/src/settings/settings-form.ts";

/**
 * The text a voice is tried with, and when it is heard: once its button is pressed, and by itself after a change of the
 * voice, the speed or the device. Typing in it, or going to another company, only ends what was heard before.
 */
export class VoiceSample {
  #text = $state(translate("voice_preview_sample"));
  #preview = $state.raw<Preview>();
  /** Where in the text the clip starts. */
  #startCharacter = 0;
  #request = 0;
  readonly #player = new PreviewPlayback();
  readonly #makeClip: SettingsForm["preview"];

  constructor(makeClip: SettingsForm["preview"]) {
    this.#makeClip = makeClip;
  }

  get text() {
    return this.#text;
  }

  set text(text: string) {
    if (text !== this.#text) {
      this.#text = text;
      this.drop();
    }
  }

  get #clip() {
    return this.#preview?.kind === PreviewKind.READY ? this.#preview : undefined;
  }

  /** Whether there is a clip of this very text to go back to the start of. */
  get isReady() {
    return this.#clip !== undefined;
  }

  get isPlaying() {
    return this.#player.isPlaying;
  }

  /** Why there is no clip. */
  get failure() {
    return this.#preview?.kind === PreviewKind.FAILED ? this.#preview.message : undefined;
  }

  /** Ends what is heard, or still being made, and forgets it: nothing plays until it is asked for again. */
  drop() {
    this.#request += 1;
    this.#preview = undefined;
    this.#player.stop();
  }

  play() {
    if (this.#text.trim() !== "") {
      void this.#playFrom(0);
    }
  }

  /** After a change of the voice or the speed: goes on from the word being said, or else plays from the start. */
  replay() {
    const clip = this.#clip;
    const isFromStart = clip === undefined || this.#player.isEnded;
    if (isFromStart) {
      this.play();
      return;
    }

    const word = clip.words.findLast(candidate => candidate.seconds <= this.#player.seconds);
    void this.#playFrom(this.#startCharacter + (word?.character ?? 0));
  }

  /** After a change of the device: what is heard moves there by itself, and otherwise it is played there. */
  playOnDevice() {
    if (!this.isPlaying) {
      this.rewind();
    }
  }

  /** From the text's start, which takes a new clip when this one holds only its end, as after a change of voice midway. */
  rewind() {
    const isWhole = this.isReady && this.#startCharacter === 0;
    if (isWhole) {
      this.#player.restart();
    } else {
      this.play();
    }
  }

  /** The one button: plays, pauses and goes on. */
  press() {
    const isDone = !this.isReady || this.#player.isEnded;
    if (isDone) {
      this.rewind();
    } else {
      this.#player.toggle();
    }
  }

  async #playFrom(character: number) {
    this.#request += 1;
    const request = this.#request;
    if (this.failure !== undefined) {
      this.#preview = undefined;
    }

    const preview = await this.#makeClip(this.#text.slice(character));
    // A later change asked for another clip meanwhile, or for none
    if (request !== this.#request) {
      return;
    }

    this.#startCharacter = character;
    this.#preview = preview;

    if (preview.kind === PreviewKind.READY) {
      this.#player.start(preview.audio);
    }
  }
}
