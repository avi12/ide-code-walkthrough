import { base64ToBytes, decodeAudio } from "@ide-code-walkthrough/shared/audio";
import type { ClipAudio, ClipEventName, ClipHost } from "@ide-code-walkthrough/shared/page/clip-audio.ts";
import type { NarrationView } from "@ide-code-walkthrough/shared/protocol";
import { AudioPlayer } from "intellij-svelte/audio";

import { followOutputDevice } from "@/jetbrains/src/audio/output-device.ts";

const FRAME_MS = 40;

/** What a clip is made from: the narration's MP3 or WAV, as base64. */
export type EncodedClip = Readonly<Pick<NarrationView, "audio">>;

/** Why a clip could not be played; it is said in the IDE, not left to a console. */
export type ClipFailureHandler = (error: unknown) => void;

/**
 * A clip of the IDE's speakers; shared by the step's narration and the spoken answers. It is decoded to PCM here
 * and `AudioPlayer` (Java Sound in the host) plays it, as an `Audio` element would in a page.
 */
export function createNativeClip({ clip, onFailure }: { clip: EncodedClip; onFailure: ClipFailureHandler }) {
  const player = new AudioPlayer();
  const output = followOutputDevice(player);
  const loaded = decodeAudio(base64ToBytes(clip.audio)).then(pcm => output.load(pcm));
  // A clip that cannot be decoded or opened is reported once, and its play() rejects as a blocked one does
  loaded.catch(onFailure);
  return {
    get currentTime() {
      return player.currentTime;
    },
    set currentTime(seconds: number) {
      player.currentTime = seconds;
    },
    get paused() {
      return player.paused;
    },
    get ended() {
      return player.ended;
    },
    async play() {
      await loaded;
      await player.play();
    },
    pause() {
      player.pause();
    },
    addEventListener(type: ClipEventName, listener: () => void) {
      player.addEventListener(type, listener);
    },
    dispose() {
      output.stop();
      player.close();
    }
  } satisfies ClipAudio;
}

/** The narration player's host in the IDE: speakers through Java Sound, and a timer in place of the animation frame. */
export function nativeClipHost(onFailure: ClipFailureHandler) {
  const timers = new Map<number, NodeJS.Timeout>();
  let nextHandle = 0;
  return {
    createClip: clip =>
      createNativeClip({
        clip,
        onFailure
      }),
    requestFrame(callback) {
      nextHandle += 1;
      const handle = nextHandle;
      timers.set(
        handle,
        setTimeout(() => {
          timers.delete(handle);
          callback();
        }, FRAME_MS)
      );
      return handle;
    },
    cancelFrame(handle) {
      clearTimeout(timers.get(handle));
      timers.delete(handle);
    }
  } satisfies ClipHost;
}
