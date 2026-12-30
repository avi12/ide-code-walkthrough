import { durationMs, encodeWav, type PcmClip, sliceFrom } from "@/shared/src/audio/index.ts";
import type { PcmPlayer, PlayOutcome } from "@/shared/src/host/audio/index.ts";
import { PlayOutcomeKind } from "@/shared/src/host/audio/pcm-player.ts";
import { createPlaybackClock } from "@/shared/src/host/os-audio/playback/playback-clock.ts";
import type { ClipPlayer } from "@/shared/src/host/os-audio/system/clip-player.ts";
import { playerCommands, toolNames } from "@/shared/src/host/os-audio/system/commands.ts";
import type { ToolCommand } from "@/shared/src/host/os-audio/system/commands.ts";
import type { OsPlatform } from "@/shared/src/host/os-audio/system/platform.ts";
import type { ProcessRunner, RunningProcess } from "@/shared/src/host/os-audio/system/process-runner.ts";
import { startFirst, StartOutcomeKind } from "@/shared/src/host/os-audio/system/process-runner.ts";
import type { TempFiles } from "@/shared/src/host/os-audio/system/temp-files.ts";
import { translate } from "@/shared/src/i18n/index.ts";

const EMPTY_CLIP: PcmClip = {
  pcm: new Uint8Array(),
  sampleRate: 1,
  channels: 1
};

/**
 * Plays a clip through a player of WAV files: ours where the host ships it, otherwise the system's own. They report no
 * position, so the position is a clock from the moment the player started; pausing stops the player and playing again
 * starts it on the rest. One that fails, as when the device it plays on goes away, hands the rest to the next.
 */
export function createOsPlayer({
  platform,
  clipPlayer,
  runner,
  files,
  now
}: {
  platform: OsPlatform;
  clipPlayer?: ClipPlayer | undefined;
  runner: ProcessRunner;
  files: TempFiles;
  now: () => number;
}) {
  const clock = createPlaybackClock({ now });
  const endedListeners: (() => void)[] = [];
  let clip = EMPTY_CLIP;
  let running: RunningProcess | undefined;
  let starting = 0;

  function positionMs() {
    return Math.min(clock.position(), durationMs(clip));
  }

  function halt() {
    const stopping = running;
    running = undefined;
    stopping?.kill();
  }

  function end() {
    clock.stopAt(durationMs(clip));
    for (const listener of endedListeners) {
      listener();
    }
  }

  /** Goes on with the players after the `tried` ones, from where the last of them got; ends when none is left. */
  async function playOnWithout(tried: number) {
    const token = starting + 1;
    const outcome = await playFrom({
      from: positionMs(),
      tried
    });
    const isLast = outcome.kind === PlayOutcomeKind.UNAVAILABLE && starting === token;
    if (isLast) {
      end();
    }
  }

  async function playFrom({ from, tried }: { from: number; tried: number }) {
    starting += 1;
    const token = starting;
    const file = await files.write(
      encodeWav(
        sliceFrom({
          clip,
          milliseconds: from
        })
      )
    );
    const commands: readonly ToolCommand[] = playerCommands({
      platform,
      file,
      clipPlayer
    });
    const started = await startFirst({
      runner,
      commands: commands.slice(tried)
    });
    if (started.kind !== StartOutcomeKind.STARTED) {
      void files.remove(file);
      return {
        kind: PlayOutcomeKind.UNAVAILABLE,
        reason:
          started.kind === StartOutcomeKind.MISSING
            ? translate("audio_player_missing", toolNames(platform))
            : translate("audio_player_failed", started.reason)
      } satisfies PlayOutcome;
    }

    const { process } = started;
    if (starting !== token) {
      void files.remove(file);
      process.kill();
      return { kind: PlayOutcomeKind.PLAYING };
    }

    running = process;
    clock.start({
      from,
      latencyMs: started.command.latencyMs
    });
    process.onExit(({ isFailure }) => {
      void files.remove(file);

      if (running !== process) {
        return;
      }

      running = undefined;

      if (isFailure) {
        void playOnWithout(commands.indexOf(started.command) + 1);
        return;
      }

      end();
    });
    return { kind: PlayOutcomeKind.PLAYING };
  }

  async function play() {
    if (clock.isRunning()) {
      return { kind: PlayOutcomeKind.PLAYING };
    }

    const from = positionMs() >= durationMs(clip) ? 0 : positionMs();
    clock.stopAt(from);
    return playFrom({
      from,
      tried: 0
    });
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
      starting += 1;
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
