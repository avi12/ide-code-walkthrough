import { decodeAudio } from "@/shared/src/audio/index.ts";
import { createHostClipPlayback } from "@/shared/src/host/audio/index.ts";
import type { ClipStateView } from "@/shared/src/protocol/index.ts";

import { createOsPlayer } from "./playback/os-player.ts";
import { osPlatformOf } from "./system/platform.ts";
import { nodeProcessRunner } from "./system/process-runner.ts";
import { nodeTempFiles } from "./system/temp-files.ts";

/** The host's own audio on this machine: narration playback. */
export function createOsAudio({
  post,
  warn
}: {
  post: (state: ClipStateView) => void;
  warn: (message: string) => void;
}) {
  return createHostClipPlayback({
    player: createOsPlayer({
      platform: osPlatformOf(process.platform),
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
