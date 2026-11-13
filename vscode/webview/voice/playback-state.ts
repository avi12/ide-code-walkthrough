/** Counts the audio chunks queued on the speakers and says when the speakers start and stop being heard. */
export class PlaybackState {
  #queued = 0;

  /** True when this chunk made the speakers start. */
  chunkQueued(): boolean {
    this.#queued += 1;
    return this.#queued === 1;
  }

  /** True when this was the last queued chunk, so the speakers stopped. */
  chunkEnded(): boolean {
    if (this.#queued === 0) {
      return false;
    }

    this.#queued -= 1;
    return this.#queued === 0;
  }

  /** True when something was queued and is now dropped. */
  cleared(): boolean {
    const wasSpeaking = this.#queued > 0;
    this.#queued = 0;
    return wasSpeaking;
  }
}
