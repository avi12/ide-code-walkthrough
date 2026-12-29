import type { PcmClip } from "@/shared/src/audio/index.ts";
import type { PcmPlayer, PlayOutcome } from "@/shared/src/host/audio/index.ts";
import type { ToolCommand } from "@/shared/src/host/os-audio/system/commands.ts";
import type { ProcessRunner, RunningProcess } from "@/shared/src/host/os-audio/system/process-runner.ts";
import type { TempFiles } from "@/shared/src/host/os-audio/system/temp-files.ts";

/** A tool that runs until the test ends it or kills it. */
function createFakeProcess() {
  const exitListeners: Parameters<RunningProcess["onExit"]>[0][] = [];
  function exit(isFailure: boolean) {
    for (const listener of exitListeners) {
      listener({ isFailure });
    }
  }
  function finish() {
    exit(false);
  }
  const process = {
    isKilled: false,
    onExit(listener: (typeof exitListeners)[number]) {
      exitListeners.push(listener);
    },
    kill() {
      process.isKilled = true;
      finish();
    },
    finish,
    fail() {
      exit(true);
    }
  } satisfies RunningProcess & Record<string, unknown>;
  return process;
}

/** A system that has only the programs it is given. */
export function createFakeRunner(installed: readonly string[]) {
  const present: ReadonlySet<string> = new Set(installed);
  const started: {
    command: ToolCommand;
    process: ReturnType<typeof createFakeProcess>;
  }[] = [];
  return {
    started,
    start(command: ToolCommand) {
      if (!present.has(command.command)) {
        return Promise.resolve({ kind: "missing" });
      }

      const process = createFakeProcess();
      started.push({
        command,
        process
      });
      return Promise.resolve({
        kind: "started",
        process
      });
    }
  } satisfies ProcessRunner & Record<string, unknown>;
}

/** Temporary files that are only listed, never written to disk. */
export function createFakeFiles() {
  const written: {
    path: string;
    bytes: Uint8Array;
  }[] = [];
  const removed: string[] = [];
  return {
    written,
    removed,
    write(bytes: Uint8Array) {
      const path = `/tmp/${written.length}.wav`;
      written.push({
        path,
        bytes
      });
      return Promise.resolve(path);
    },
    remove(path: string) {
      removed.push(path);
      return Promise.resolve();
    }
  } satisfies TempFiles & Record<string, unknown>;
}

const SAMPLE_RATE = 1000;

/** One second of mono PCM at 1 kHz, so a frame is a millisecond. */
export function secondOfPcm() {
  return {
    pcm: new Uint8Array(SAMPLE_RATE * 2),
    sampleRate: SAMPLE_RATE,
    channels: 1
  } satisfies PcmClip;
}

/** A `PcmPlayer` whose state the test reads and sets. */
export interface FakePlayer extends PcmPlayer {
  positionMs: number;
  isPlaying: boolean;
  loaded: PcmClip | undefined;
  outcome: PlayOutcome;
  end(): void;
}

/** A player that does what it is told and reports a position the test sets. */
export function createFakePlayer() {
  const endedListeners: (() => void)[] = [];
  const player: FakePlayer = {
    positionMs: 0,
    isPlaying: false,
    loaded: undefined,
    outcome: {
      kind: "playing"
    },
    load(clip: PcmClip) {
      player.loaded = clip;
      player.isPlaying = false;
      player.positionMs = 0;
    },
    play() {
      player.isPlaying = player.outcome.kind === "playing";
      return Promise.resolve(player.outcome);
    },
    pause() {
      player.isPlaying = false;
    },
    seek(milliseconds: number) {
      player.positionMs = milliseconds;
      return Promise.resolve();
    },
    onEnded(listener: () => void) {
      endedListeners.push(listener);
    },
    dispose() {
      player.isPlaying = false;
    },
    end() {
      player.isPlaying = false;
      for (const listener of endedListeners) {
        listener();
      }
    }
  };
  return player;
}
