// Opus packets as PCM, for the services that answer in Opus (Claude's voices). Not in the audio index: only the node
// side decodes it, and the pages that play a clip never carry this decoder.
import { OpusDecoder, OpusDecoderWebWorker } from "opus-decoder";

import { samplesToClip } from "./pcm-clip.ts";

// Both are read for the reason given in decode-mp3.ts: bun's bundler drops the worker class the package still names
const DECODERS = [OpusDecoder, OpusDecoderWebWorker] as const;

/** What the services speak in: mono, at 48 kHz. */
const OPUS_FORMAT = {
  sampleRate: 48_000,
  channels: 1
} as const;

/** Decodes the packets of one stream, in order, to mono 16-bit PCM; it rejects when none holds audio. */
export async function decodeOpusPackets(packets: Uint8Array[]) {
  const decoder = new DECODERS[0](OPUS_FORMAT);
  try {
    await decoder.ready;
    return samplesToClip(decoder.decodeFrames(packets));
  } finally {
    decoder.free();
  }
}
