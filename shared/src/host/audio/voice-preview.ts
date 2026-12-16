// The voice preview: a sample read in the voice just picked, played by the host, with rewind and play or pause.
import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import type { NarrationOutcome } from "@/shared/src/node/narration/service.ts";
import { NarrationOutcomeKind } from "@/shared/src/node/narration/service.ts";
import type { ClipStateView } from "@/shared/src/protocol/index.ts";
import { PREVIEW_CLIP } from "@/shared/src/protocol/messaging/clips.ts";
import { WalkthroughMessage } from "@/shared/src/protocol/messaging/protocol-map.ts";

export interface VoicePreviewPorts {
  /** The playback the preview plays through; it reports to `post`. */
  readonly clips: (post: (state: ClipStateView) => void) => ClipPlayback;
  /** The sample as audio, in the chosen voice and at the chosen speed. */
  readonly narrate: (text: string) => Promise<NarrationOutcome>;
  readonly warn: (message: string) => void;
  /** Called whenever what the controls show differs. */
  readonly onChange: () => void;
}

/** Plays a sample of the chosen voice; the presenter only shows `isLoaded` and `isPlaying` and calls back. */
export function createVoicePreview(ports: VoicePreviewPorts) {
  let isLoaded = false;
  let isPlaying = false;
  let isEnded = false;
  let isDisposed = false;

  const clips = ports.clips(state => {
    if (state.clip !== PREVIEW_CLIP) {
      return;
    }

    const isChanged = state.isPlaying !== isPlaying || state.isEnded !== isEnded;

    ({ isPlaying, isEnded } = state);

    if (isChanged) {
      ports.onChange();
    }
  });

  function play() {
    clips.handle({
      type: WalkthroughMessage.CLIP_PLAY,
      clip: PREVIEW_CLIP
    });
  }

  /** Plays the sample again from its start, whether it was playing, paused or over. */
  function fromStart() {
    if (!isLoaded) {
      return;
    }

    clips.handle({
      type: WalkthroughMessage.CLIP_SEEK,
      clip: PREVIEW_CLIP,
      seconds: 0
    });
    play();
  }

  return {
    get isLoaded() {
      return isLoaded;
    },
    get isPlaying() {
      return isPlaying;
    },
    /** Reads `text` in the chosen voice and plays it; a failure is told through `warn`. */
    async load(text: string) {
      const result = await ports.narrate(text);
      if (isDisposed) {
        return;
      }

      if (result.kind !== NarrationOutcomeKind.READY) {
        ports.warn(result.message);
        return;
      }

      const loaded = await clips.load({
        clip: PREVIEW_CLIP,
        audio: result.outcome.clip.audio
      });
      if (isDisposed) {
        return;
      }

      if (loaded.kind === LoadOutcomeKind.FAILED) {
        ports.warn(loaded.message);
        return;
      }

      isLoaded = true;
      ports.onChange();
      play();
    },
    toggle() {
      if (!isLoaded) {
        return;
      }

      if (isPlaying) {
        clips.handle({
          type: WalkthroughMessage.CLIP_PAUSE,
          clip: PREVIEW_CLIP
        });
        return;
      }

      // A sample that has ended plays again from its start
      if (isEnded) {
        fromStart();
        return;
      }

      play();
    },
    fromStart,
    dispose() {
      isDisposed = true;
      clips.dispose();
    }
  };
}

/** A voice preview; see `createVoicePreview`. */
export type VoicePreview = ReturnType<typeof createVoicePreview>;
