// Runs on the audio thread: gathers the microphone's 128-sample blocks into ~100 ms frames and posts them as floats.
// Plain JavaScript on purpose: it is loaded by URL into an AudioWorklet, outside the page's bundle and type check.
const FRAME_SAMPLES = 1600;

class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(FRAME_SAMPLES);
    this.filled = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel === undefined) {
      return true;
    }

    let offset = 0;
    while (offset < channel.length) {
      const count = Math.min(channel.length - offset, FRAME_SAMPLES - this.filled);
      this.frame.set(channel.subarray(offset, offset + count), this.filled);
      this.filled += count;
      offset += count;

      if (this.filled === FRAME_SAMPLES) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(FRAME_SAMPLES);
        this.filled = 0;
      }
    }
    return true;
  }
}

registerProcessor("mic-processor", MicProcessor);
