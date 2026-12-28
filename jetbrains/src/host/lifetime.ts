/** Starts one; `signal` aborts when the plugin stops before it is up, and then it answers undefined and leaves nothing. */
type Start<Running> = (signal: AbortSignal) => Promise<Running | undefined>;

/**
 * One running thing, started by whoever asks first. The dev server stops the plugin and runs it again in the same
 * process, at times while one is still starting: that one is told, so it never comes up beside the next.
 *
 * @param start - Starts one.
 * @returns `ready` for the running one, `abandon` for when the plugin stops, and `take` to stop it by hand.
 * @example
 *   const lifetime = createLifetime(signal => start({ signal }));
 *   addEventListener("pagehide", lifetime.abandon);
 */
export function createLifetime<Running>(start: Start<Running>) {
  let starting: Promise<Running | undefined> | undefined;
  let stop = new AbortController();

  async function ready() {
    let running: Running | undefined;
    // Nothing came up when the plugin stopped meanwhile: whoever still waits gets the next one
    while (running === undefined) {
      starting ??= start(stop.signal);
      running = await starting;
    }

    return running;
  }

  return {
    ready,
    /** The plugin stopped: the running one ends with it, one still starting is called off, and the next ask starts anew. */
    abandon() {
      starting = undefined;
      stop.abort();
      stop = new AbortController();
    },
    /** Hands over the running one, once it is up, to be stopped; undefined when there is none. */
    take() {
      const taken = starting;
      starting = undefined;
      return taken ?? Promise.resolve(undefined);
    }
  };
}
