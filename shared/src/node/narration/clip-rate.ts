import { decodeAudio, encodeWav, stretchTime } from "@/shared/src/audio/index.ts";
import { RATE_NORMAL } from "@/shared/src/narration/index.ts";
import type { NarrationClip, RatePercent } from "@/shared/src/narration/index.ts";
import { AudioFormat } from "@/shared/src/narration/speech/types.ts";

const PERCENT = 100;

/** Brings a clip spoken at normal speed to `rate`, its words included; the voice keeps its pitch. */
export async function clipAtRate({ clip, rate }: { clip: NarrationClip; rate: RatePercent }) {
  if (rate === RATE_NORMAL) {
    return clip;
  }

  const speed = 1 + rate / PERCENT;
  const spoken = await decodeAudio(clip.audio);
  return {
    mimeType: AudioFormat.WAV,
    audio: encodeWav(
      stretchTime({
        clip: spoken,
        speed
      })
    ),
    words: clip.words.map(word => ({
      ...word,
      offsetMilliseconds: Math.floor(word.offsetMilliseconds / speed),
      durationMilliseconds: Math.floor(word.durationMilliseconds / speed)
    }))
  } satisfies NarrationClip;
}
