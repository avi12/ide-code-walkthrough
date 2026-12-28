import { decodeAudio } from "@/shared/src/audio/index.ts";
import { createHostClipPlayback } from "@/shared/src/host/audio/index.ts";
import type { ClipStateView } from "@/shared/src/protocol/index.ts";

import { createOsPlayer } from "./playback/os-player.ts";
import { osPlatformOf } from "./system/platform.ts";
import { nodeProcessRunner } from "./system/process-runner.ts";
import { nodeTempFiles } from "./system/temp-files.ts";

function readNow() {
  return performance.now();
}

/** The host's own audio on this machine: narration playback. */
export function createOsAudio({
  post,
  warn
}: {
  post: (state: ClipStateView) => void;
  warn: (message: string) => void;
}) {
  const platform = osPlatformOf(process.platform);
  const files = nodeTempFiles();
  const runner = nodeProcessRunner;
  return {
    clips: createHostClipPlayback({
      player: createOsPlayer({
        platform,
        runner,
        files,
        now: readNow
      }),
      decode: decodeAudio,
      post,
      warn,
      every({ milliseconds, tick }) {
        const timer = setInterval(tick, milliseconds);
        return () => clearInterval(timer);
      }
    })
  };
}
