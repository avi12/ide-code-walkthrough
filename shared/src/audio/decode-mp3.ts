// The one decoder of the narration audio (the voice service answers MP3), for every host that plays it as PCM.
import { MPEGDecoder, MPEGDecoderWebWorker } from "mpg123-decoder";

import { samplesToClip } from "./pcm-clip.ts";

// The package says it has no side effects yet still names its worker class when it names the decoder, and bun's
// bundler (the Visual Studio host is compiled with it) drops that class and breaks at start: reading both keeps it
const DECODERS = [MPEGDecoder, MPEGDecoderWebWorker] as const;

/** Decodes MP3 bytes to mono 16-bit PCM; it rejects bytes that hold no audio. */
export async function decodeMp3(bytes: Uint8Array) {
  const decoder = new DECODERS[0]();
  try {
    await decoder.ready;
    return samplesToClip(decoder.decode(bytes));
  } finally {
    decoder.free();
  }
}
