// Opus packets as PCM, for the services that answer in Opus (Claude's voices). Not in the audio index: only the node
// side decodes it, and the pages that play a clip never carry this decoder.
import { OpusDecoder } from "opus-decoder";

import { toPcm16 } from "./decode-mp3.ts";
import type { PcmClip } from "./pcm-clip.ts";

const BYTES_PER_SAMPLE = 2;
/** What the services speak in: mono, at 48 kHz. */
const OPUS_SAMPLE_RATE = 48_000;
const OPUS_CHANNELS = 1;

/** Decodes the packets of one stream, in order, to mono 16-bit PCM; it rejects when none holds audio. */
export async function decodeOpusPackets(packets: readonly Uint8Array[]) {
  const decoder = new OpusDecoder({
    sampleRate: OPUS_SAMPLE_RATE,
    channels: OPUS_CHANNELS
  });
  try {
    await decoder.ready;
    const parts: Int16Array[] = [];
    for (const packet of packets) {
      const { channelData, samplesDecoded } = decoder.decodeFrame(packet);
      const [samples] = channelData;
      if (samples === undefined || samplesDecoded === 0) {
        continue;
      }

      parts.push(Int16Array.from(samples.subarray(0, samplesDecoded), toPcm16));
    }
    const sampleCount = parts.reduce((total, part) => total + part.length, 0);
    if (sampleCount === 0) {
      throw new Error("The audio holds no Opus packets");
    }

    const pcm = new Uint8Array(sampleCount * BYTES_PER_SAMPLE);
    const view = new DataView(pcm.buffer);
    let sample = 0;
    for (const part of parts) {
      for (const value of part) {
        view.setInt16(sample * BYTES_PER_SAMPLE, value, true);
        sample += 1;
      }
    }
    return {
      pcm,
      sampleRate: OPUS_SAMPLE_RATE,
      channels: OPUS_CHANNELS
    } satisfies PcmClip;
  } finally {
    decoder.free();
  }
}
