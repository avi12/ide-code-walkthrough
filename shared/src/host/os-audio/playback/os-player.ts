import { durationMs, encodeWav, type PcmClip, sliceFrom } from "@/shared/src/audio/index.ts";
import type { PcmPlayer, PlayOutcome } from "@/shared/src/host/audio/index.ts";
import { PlayOutcomeKind } from "@/shared/src/host/audio/pcm-player.ts";
import { createPlaybackClock } from "@/shared/src/host/os-audio/playback/playback-clock.ts";
import { filePlayerCommands, toolNames } from "@/shared/src/host/os-audio/system/commands.ts";
import { OsPlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { ProcessRunner, RunningProcess, StartOutcome } from "@/shared/src/host/os-audio/system/process-runner.ts";
import { startFirst, StartOutcomeKind } from "@/shared/src/host/os-audio/system/process-runner.ts";
import type { TempFiles } from "@/shared/src/host/os-audio/system/temp-files.ts";
import { translate } from "@/shared/src/i18n/index.ts";

/** How long each system's player takes from start to first sound; estimates, not measured. */
const START_LATENCY_MS = {
  [OsPlatform.WINDOWS]: 350,
  [OsPlatform.MACOS]: 80,
  [OsPlatform.LINUX]: 80
} as const satisfies Record<OsPlatform, number>;

const EMPTY_CLIP: PcmClip = {
  pcm: new Uint8Array(),
  sampleRate: 1,
  channels: 1
};

interface Run {
  readonly process: RunningProcess;
  readonly file: string;
}

/**
 * Plays a clip through the system's own player on a WAV file. Those players report no position, so the position is
 * a clock from the moment the player started; pausing stops the player and playing again starts it on the rest.
 */
export function createOsPlayer({
  platform,
  runner,
  files,
  now
}: {
  platform: OsPlatform;
  runner: ProcessRunner;
  files: TempFiles;
  now: () => number;
}) {
  const clock = createPlaybackClock({
    now,
    latencyMs: START_LATENCY_MS[platform]
  });
  const endedListeners: (() => void)[] = [];
  let clip = EMPTY_CLIP;
  let run: Run | undefined;
  let starting = 0;

  function positionMs() {
    return Math.min(clock.position(), durationMs(clip));
  }

  function halt() {
    const stopping = run;
    run = undefined;
    stopping?.process.kill();
  }

  function unavailable({
    started,
    file
  }: {
    started: Exclude<StartOutcome, { kind: typeof StartOutcomeKind.STARTED }>;
    file: string;
  }) {
    return {
      kind: PlayOutcomeKind.UNAVAILABLE,
      reason:
        started.kind === StartOutcomeKind.MISSING
          ? translate(
              "audio_player_missing",
              toolNames(
                filePlayerCommands({
                  platform,
                  file
                })
              )
            )
          : translate("audio_player_failed", started.reason)
    } satisfies PlayOutcome;
  }

  async function play() {
    if (clock.isRunning()) {
      return { kind: PlayOutcomeKind.PLAYING };
    }

    const from = positionMs() >= durationMs(clip) ? 0 : positionMs();
    clock.stopAt(from);
    starting += 1;
    const token = starting;
    const file = await files.write({
      bytes: encodeWav(
        sliceFrom({
          clip,
          milliseconds: from
        })
      ),
      extension: "wav"
    });
    const started = await startFirst({
      runner,
      commands: filePlayerCommands({
        platform,
        file
      })
    });
    const isUnusable = started.kind !== StartOutcomeKind.STARTED || starting !== token;
    if (isUnusable) {
      void files.remove(file);

      if (started.kind === StartOutcomeKind.STARTED) {
        started.process.kill();
        return { kind: PlayOutcomeKind.PLAYING };
      }

      return unavailable({
        started,
        file
      });
    }

    const playing = {
      process: started.process,
      file
    };
    run = playing;
    clock.start(from);
    started.process.onExit(() => {
      void files.remove(file);

      if (run !== playing) {
        return;
      }

      run = undefined;
      clock.stopAt(durationMs(clip));
      for (const listener of endedListeners) {
        listener();
      }
    });
    return { kind: PlayOutcomeKind.PLAYING };
  }

  function pause() {
    starting += 1;
    const stoppedAt = positionMs();
    halt();
    clock.stopAt(stoppedAt);
  }

  return {
    get isPlaying() {
      return clock.isRunning();
    },
    get positionMs() {
      return positionMs();
    },
    load(next: PcmClip) {
      halt();
      clip = next;
      clock.stopAt(0);
    },
    play,
    pause,
    async seek(milliseconds: number) {
      const wasPlaying = clock.isRunning();
      pause();
      clock.stopAt(Math.min(Math.max(0, milliseconds), durationMs(clip)));

      if (wasPlaying) {
        await play();
      }
    },
    onEnded(listener: () => void) {
      endedListeners.push(listener);
    },
    dispose() {
      starting += 1;
      halt();
    }
  } satisfies PcmPlayer;
}
