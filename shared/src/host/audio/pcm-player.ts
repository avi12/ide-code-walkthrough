import type { PcmClip } from "@/shared/src/audio/index.ts";

export const PlayOutcomeKind = {
  PLAYING: "playing",
  UNAVAILABLE: "unavailable"
} as const;

export type PlayOutcome =
  | { readonly kind: typeof PlayOutcomeKind.PLAYING }
  | {
      readonly kind: typeof PlayOutcomeKind.UNAVAILABLE;
      readonly reason: string;
    };

/**
 * Plays one decoded clip and knows where it is. The extension host's player (the system's own tools) and the
 * JetBrains host's (the framework's audio output) both are this, so the clip logic above them is written once.
 */
export interface PcmPlayer {
  readonly positionMs: number;
  readonly isPlaying: boolean;
  /** Replaces the clip, stopped at its start. */
  load(clip: PcmClip): void;
  play(): Promise<PlayOutcome>;
  pause(): void;
  /** Moves to a moment; a clip that was playing keeps playing from there. */
  seek(milliseconds: number): Promise<void>;
  /** Called once each time the clip plays to its end. */
  onEnded(listener: () => void): void;
  dispose(): void;
}
