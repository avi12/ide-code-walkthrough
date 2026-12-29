import { encodeWav } from "@/shared/src/audio/index.ts";
import type { PcmClip } from "@/shared/src/audio/index.ts";

import { ChunkOutcomeKind } from "./voice-client.ts";
import type { ChunkOutcome } from "./voice-client.ts";
import { estimateWords } from "./word-timing/estimate-words.ts";

/** A decoded answer as the speech of `text`, for a service that sends no word timings: they are estimated from its sound. */
export function spokenWav({ clip, text }: { clip: PcmClip; text: string }) {
  return {
    kind: ChunkOutcomeKind.SPOKEN,
    audio: encodeWav(clip),
    words: estimateWords({
      text,
      clip
    })
  } satisfies ChunkOutcome;
}
