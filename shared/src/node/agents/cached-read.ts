export const CACHE_LIFETIME_MS = 30_000;

interface Cached<T> {
  readonly value: T;
  readonly readAt: number;
}

/** What `read` found on this machine, looked for again once it is 30 seconds old or forgotten. */
export function createCachedRead<T>({ read, now }: { read: () => T; now: () => number }) {
  let cached: Cached<T> | undefined;
  return {
    get() {
      const nowMs = now();
      if (cached === undefined || nowMs - cached.readAt >= CACHE_LIFETIME_MS) {
        cached = {
          value: read(),
          readAt: nowMs
        };
      }

      return cached.value;
    },
    forget() {
      cached = undefined;
    }
  };
}
