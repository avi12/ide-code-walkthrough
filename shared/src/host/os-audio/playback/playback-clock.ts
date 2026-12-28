/**
 * Where a clip is, from a wall clock: audio played by another process reports no position of its own.
 * `latencyMs` is how long a player takes to make its first sound after it was started.
 */
export function createPlaybackClock({ now, latencyMs = 0 }: { now: () => number; latencyMs?: number }) {
  let fromMs = 0;
  let startedAt: number | undefined;

  /** The position now, never before where the clock was started from. */
  function position() {
    return startedAt === undefined ? fromMs : fromMs + Math.max(0, now() - startedAt - latencyMs);
  }

  return {
    isRunning: () => startedAt !== undefined,
    position,
    start(from: number) {
      fromMs = from;
      startedAt = now();
    },
    /** Holds the clock at a position, stopped. */
    stopAt(positionMs: number) {
      fromMs = positionMs;
      startedAt = undefined;
    }
  };
}
