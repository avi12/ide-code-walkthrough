import type { PcmClip } from "@/shared/src/audio/index.ts";
import { durationMs } from "@/shared/src/audio/index.ts";
import type { PcmPlayer } from "@/shared/src/host/audio/pcm-player.ts";
import { PlayOutcomeKind } from "@/shared/src/host/audio/pcm-player.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";
import type { ClipId, ClipStateView, WebviewMessage } from "@/shared/src/protocol/index.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";
import { errorText } from "@/shared/src/text.ts";

const STATE_INTERVAL_MS = 100;

/** What a page asks of the clip the host holds. */
export type ClipCommand = Extract<
  WebviewMessage,
  {
    type:
      | typeof WalkthroughMessage.CLIP_PLAY
      | typeof WalkthroughMessage.CLIP_PAUSE
      | typeof WalkthroughMessage.CLIP_STOP
      | typeof WalkthroughMessage.CLIP_SEEK;
  }
>;

export function isClipCommand(message: WebviewMessage): message is ClipCommand {
  return (
    message.type === WalkthroughMessage.CLIP_PLAY ||
    message.type === WalkthroughMessage.CLIP_PAUSE ||
    message.type === WalkthroughMessage.CLIP_STOP ||
    message.type === WalkthroughMessage.CLIP_SEEK
  );
}

export const LoadOutcomeKind = {
  LOADED: "loaded",
  FAILED: "failed"
} as const;

export type LoadOutcome =
  | { readonly kind: typeof LoadOutcomeKind.LOADED }
  | {
      readonly kind: typeof LoadOutcomeKind.FAILED;
      readonly message: string;
    };

/** What the walkthrough host needs of the playback of narration; the pages only mirror what it reports. */
export interface ClipPlayback {
  /** Takes the place of the clip held, stopped at its start. */
  load(request: { clip: ClipId; audio: Uint8Array }): Promise<LoadOutcome>;
  handle(command: ClipCommand): void;
  /** Another device was chosen: what is playing goes on there. */
  moveOutput(): void;
  dispose(): void;
}

export interface ClipPlaybackPorts {
  readonly player: PcmPlayer;
  readonly decode: (audio: Uint8Array) => Promise<PcmClip>;
  readonly post: (state: ClipStateView) => void;
  readonly warn: (message: string) => void;
  /** Calls `tick` every `milliseconds` until the returned function is called. */
  readonly every: (args: { milliseconds: number; tick: () => void }) => () => void;
}

/**
 * The one clip the host plays for the pages (the step's narration or an answer read aloud): it decodes what it is
 * given, plays it through a `PcmPlayer`, and tells the pages where it is so they can show it and follow the words.
 */
export function createHostClipPlayback(ports: ClipPlaybackPorts) {
  const { player } = ports;
  let current: ClipId | undefined;
  let duration = 0;
  let isEnded = false;
  let stopTicking: (() => void) | undefined;

  function endTicking() {
    stopTicking?.();
    stopTicking = undefined;
  }

  /** Tells the pages how it is going, and keeps doing so while the clip plays. */
  function publish() {
    if (current === undefined) {
      return;
    }

    const { isPlaying, positionMs } = player;
    ports.post({
      clip: current,
      isPlaying,
      isEnded,
      positionMs
    });

    if (isPlaying && stopTicking === undefined) {
      stopTicking = ports.every({
        milliseconds: STATE_INTERVAL_MS,
        tick: publish
      });
    } else if (!isPlaying) {
      endTicking();
    }
  }

  async function play() {
    isEnded = false;
    const outcome = await player.play();
    if (outcome.kind === PlayOutcomeKind.UNAVAILABLE) {
      ports.warn(outcome.reason);
    }

    publish();
  }

  async function seek(milliseconds: number) {
    isEnded = false;
    await player.seek(Math.min(milliseconds, duration));
    publish();
  }

  player.onEnded(() => {
    isEnded = true;
    publish();
  });

  return {
    async load({ clip, audio }) {
      let decoded: PcmClip;
      try {
        decoded = await ports.decode(audio);
      } catch (error) {
        return {
          kind: LoadOutcomeKind.FAILED,
          message: translate("audio_decode_failed", errorText(error))
        };
      }

      player.load(decoded);
      current = clip;
      duration = durationMs(decoded);
      isEnded = false;
      publish();
      return { kind: LoadOutcomeKind.LOADED };
    },
    handle(command) {
      if (command.clip !== current) {
        return;
      }

      switch (command.type) {
        case WalkthroughMessage.CLIP_PLAY:
          void play();
          return;
        case WalkthroughMessage.CLIP_PAUSE:
          player.pause();
          publish();
          return;
        case WalkthroughMessage.CLIP_SEEK:
          void seek(command.seconds * MILLISECONDS_PER_SECOND);
          return;
        case WalkthroughMessage.CLIP_STOP:
          player.pause();
          current = undefined;
          endTicking();
          return;
      }
    },
    moveOutput() {
      if (player.isPlaying) {
        void seek(player.positionMs);
      }
    },
    dispose() {
      endTicking();
      player.dispose();
      current = undefined;
    }
  } satisfies ClipPlayback;
}
