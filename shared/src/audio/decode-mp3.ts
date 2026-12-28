// The one decoder of the narration audio (the voice service answers MP3), for every host that plays it as PCM.
import { MPEGDecoder, MPEGDecoderWebWorker } from "mpg123-decoder";

import type { PcmClip } from "./pcm-clip.ts";

const PCM16_MAX = 0x7fff;
const PCM16_MIN = -0x8000;
const BYTES_PER_SAMPLE = 2;
// The package says it has no side effects yet still names its worker class when it names the decoder, and bun's
// bundler (the Visual Studio host is compiled with it) drops that class and breaks at start: reading both keeps it
const DECODERS = [MPEGDecoder, MPEGDecoderWebWorker] as const;

/** A float sample in -1..1 as a 16-bit one. */
export function toPcm16(sample: number) {
  const clamped = Math.min(1, Math.max(-1, sample));
  return Math.round(clamped < 0 ? clamped * -PCM16_MIN : clamped * PCM16_MAX);
}

/** Decodes MP3 bytes to mono 16-bit PCM; it rejects bytes that hold no audio. */
export async function decodeMp3(bytes: Uint8Array) {
  const decoder = new DECODERS[0]();
  try {
    await decoder.ready;
    const { channelData, samplesDecoded, sampleRate } = decoder.decode(bytes);
    if (samplesDecoded === 0 || channelData.length === 0) {
      throw new Error("The audio holds no MP3 frames");
    }

    // Speech is mono: the decoder's channels are averaged, which keeps a mono clip as it was and halves a stereo one
    const pcm = new Uint8Array(samplesDecoded * BYTES_PER_SAMPLE);
    const view = new DataView(pcm.buffer);
    for (let frame = 0; frame < samplesDecoded; frame += 1) {
      const sum = channelData.reduce((total, samples) => total + (samples[frame] ?? 0), 0);
      view.setInt16(frame * BYTES_PER_SAMPLE, toPcm16(sum / channelData.length), true);
    }

    return {
      pcm,
      sampleRate,
      channels: 1
    } satisfies PcmClip;
  } finally {
    decoder.free();
  }
}
