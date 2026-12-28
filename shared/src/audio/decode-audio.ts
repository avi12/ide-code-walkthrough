import { decodeMp3 } from "./decode-mp3.ts";
import { decodeWav, isWav } from "./wav.ts";

/** The samples of a narration clip, whichever of its formats (`AudioFormat`) it comes in. */
export async function decodeAudio(bytes: Uint8Array) {
  return isWav(bytes) ? decodeWav(bytes) : await decodeMp3(bytes);
}
