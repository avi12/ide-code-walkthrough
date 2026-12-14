import type { NarrationView } from "@/shared/src/protocol/index.ts";

/** What the narration player needs of one clip's audio: the part of `HTMLAudioElement` it uses. */
/** What a clip tells its listeners, by the names the web's `Audio` element gives them. */
export const ClipEventName = {
  PLAY: "play",
  PAUSE: "pause",
  ENDED: "ended"
} as const;
export type ClipEventName = (typeof ClipEventName)[keyof typeof ClipEventName];

export interface ClipAudio {
  currentTime: number;
  readonly paused: boolean;
  readonly ended: boolean;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: ClipEventName, listener: () => void): void;
  /** Frees the clip's audio for good. */
  dispose(): void;
}

/** Where a clip's audio comes from, and the clock the highlight follows; each host brings its own. */
export interface ClipHost {
  createClip(clip: NarrationView): ClipAudio;
  requestFrame(callback: () => void): number;
  cancelFrame(handle: number): void;
}
