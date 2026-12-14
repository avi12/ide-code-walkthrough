import { type ClipAudio, ClipEventName, type ClipHost } from "@ide-code-walkthrough/shared/page/clip-audio.ts";
import {
  type ClipStateView,
  STEP_CLIP,
  WalkthroughMessage,
  type WebviewMessage
} from "@ide-code-walkthrough/shared/protocol";

import { MILLISECONDS_PER_SECOND } from "@/shared/src/narration/speech/assemble.ts";

type Send = (message: WebviewMessage) => unknown;

/** One clip of the step card whose audio the extension host plays: it asks, and mirrors what the host reports. */
function createRemoteClip({ send, now }: { send: Send; now: () => number }) {
  const listeners: Record<ClipEventName, (() => void)[]> = {
    play: [],
    pause: [],
    ended: []
  };
  let positionMs = 0;
  let reportedAt = 0;
  let isPlaying = false;
  let isEnded = false;

  function emit(type: ClipEventName) {
    for (const listener of listeners[type]) {
      listener();
    }
  }

  return {
    /** Where the clip is now: the host reports about ten times a second, so the time since is added while it plays. */
    get currentTime() {
      const elapsed = isPlaying ? now() - reportedAt : 0;
      return (positionMs + elapsed) / MILLISECONDS_PER_SECOND;
    },
    set currentTime(seconds: number) {
      positionMs = seconds * MILLISECONDS_PER_SECOND;
      reportedAt = now();
      send({
        type: WalkthroughMessage.CLIP_SEEK,
        clip: STEP_CLIP,
        seconds
      });
    },
    get paused() {
      return !isPlaying;
    },
    get ended() {
      return isEnded;
    },
    play() {
      send({
        type: WalkthroughMessage.CLIP_PLAY,
        clip: STEP_CLIP
      });
      return Promise.resolve();
    },
    pause() {
      send({
        type: WalkthroughMessage.CLIP_PAUSE,
        clip: STEP_CLIP
      });
    },
    addEventListener(type: ClipEventName, listener: () => void) {
      listeners[type].push(listener);
    },
    dispose() {
      send({
        type: WalkthroughMessage.CLIP_STOP,
        clip: STEP_CLIP
      });
    },
    /** Takes the host's report and says what changed. */
    mirror(state: ClipStateView) {
      const wasPlaying = isPlaying;
      const wasEnded = isEnded;
      ({ positionMs, isPlaying, isEnded } = state);
      reportedAt = now();

      if (isPlaying && !wasPlaying) {
        emit(ClipEventName.PLAY);
      }

      if (isEnded && !wasEnded) {
        emit(ClipEventName.ENDED);
      } else if (!isPlaying && wasPlaying) {
        emit(ClipEventName.PAUSE);
      }
    }
  } satisfies ClipAudio & { mirror: unknown };
}

/**
 * The clip host of a page whose audio the extension host plays: the step's clip asks the host to play, pause and
 * seek, and follows the host's reports, so the words are highlighted from where the host really is.
 */
export function createRemoteClipHost({ send, now = () => performance.now() }: { send: Send; now?: () => number }) {
  let current: ReturnType<typeof createRemoteClip> | undefined;
  return {
    createClip() {
      const clip = createRemoteClip({
        send,
        now
      });
      current = clip;
      return clip;
    },
    /** The host's report of a clip; one that is not the step's is not this host's business. */
    receive(state: ClipStateView) {
      if (state.clip === STEP_CLIP) {
        current?.mirror(state);
      }
    },
    requestFrame: (callback: () => void) => requestAnimationFrame(callback),
    cancelFrame(handle: number) {
      cancelAnimationFrame(handle);
    }
  } satisfies ClipHost & { receive: unknown };
}
