import { decodeAudio } from "@/shared/src/audio/index.ts";
import { createHostClipPlayback } from "@/shared/src/host/audio/index.ts";
import type { ClipStateView } from "@/shared/src/protocol/index.ts";

import { createOsPlayer } from "./playback/os-player.ts";
import type { ClipPlayer } from "./system/clip-player.ts";
import { osPlatformOf } from "./system/platform.ts";
import { nodeProcessRunner } from "./system/process-runner.ts";
import { nodeTempFiles } from "./system/temp-files.ts";

export { type ClipPlayer, clipPlayerFileName, listOutputDevices } from "./system/clip-player.ts";

/** The host's own audio on this machine: narration playback, on the device `clipPlayer` names where the host ships it. */
export function createOsAudio({
  clipPlayer,
  post,
  warn
}: {
  clipPlayer?: ClipPlayer;
  post: (state: ClipStateView) => void;
  warn: (message: string) => void;
}) {
  return createHostClipPlayback({
    player: createOsPlayer({
      platform: osPlatformOf(process.platform),
      clipPlayer,
      runner: nodeProcessRunner,
      files: nodeTempFiles(),
      now: () => performance.now()
    }),
    decode: decodeAudio,
    post,
    warn,
    every({ milliseconds, tick }) {
      const timer = setInterval(tick, milliseconds);
      return () => clearInterval(timer);
    }
  });
}
