/** Where a clip is, from a wall clock: audio played by another process reports no position of its own. */
export function createPlaybackClock({ now }: { now: () => number }) {
  let fromMs = 0;
  let latency = 0;
  let startedAt: number | undefined;

  /** The position now, never before where the clock was started from. */
  function position() {
    return startedAt === undefined ? fromMs : fromMs + Math.max(0, now() - startedAt - latency);
  }

  return {
    isRunning: () => startedAt !== undefined,
    position,
    /** `latencyMs` is how long the player takes to make its first sound after it was started. */
    start({ from, latencyMs = 0 }: { from: number; latencyMs?: number }) {
      fromMs = from;
      latency = latencyMs;
      startedAt = now();
    },
    /** Holds the clock at a position, stopped. */
    stopAt(positionMs: number) {
      fromMs = positionMs;
      startedAt = undefined;
    }
  };
}
