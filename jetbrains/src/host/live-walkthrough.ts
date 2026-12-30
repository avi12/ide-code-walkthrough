import type { createWalkthrough, Running } from "@/jetbrains/src/walkthrough.ts";

/** What an edit under the development server replaces whole. */
interface Replaceable<Version> {
  /** The running one, started by whoever asks first. */
  ready(): Promise<Version>;
  /** Stops it for its successor. */
  swapOut(): Promise<void>;
}

/**
 * Whatever version of the plugin runs now, for what stays on screen while an edit replaces it: a page follows it, so it
 * goes on with the next version where it is, instead of being made anew and saying that the plugin starts.
 *
 * @param first - The version to start with.
 * @returns `current` for a command, `follow` for a page, and `replace` for the next version.
 * @example
 *   const live = createLive(createWalkthrough({ stepEmbed: StepCard }));
 *   const stop = live.follow(running => show(running.chat));
 */
export function createLive<Version extends { onSwap(listener: () => void): () => void }, Program>(
  first: Program & Replaceable<Version>
) {
  let current = first;
  let shown: Version | undefined;
  const followers = new Set<(running: Version) => void>();

  /** Starts the version that is current, if nobody did, and tells the pages once it is up. */
  async function bringUp() {
    const running = await current.ready();
    if (running === shown) {
      return;
    }

    shown = running;
    for (const follower of followers) {
      follower(running);
    }
  }

  function report(error: unknown) {
    console.error(error);
  }

  return {
    get current() {
      return current;
    },
    /** Calls `listener` with what runs, at once when it is up, and again after each edit of its code; returns the stop. */
    follow(listener: (running: Version) => void) {
      let stopSwaps: (() => void) | undefined;
      function follower(running: Version) {
        stopSwaps?.();
        stopSwaps = running.onSwap(() => listener(running));
        listener(running);
      }

      followers.add(follower);

      if (shown !== undefined) {
        follower(shown);
      }

      bringUp().catch(report);
      return () => {
        followers.delete(follower);
        stopSwaps?.();
      };
    },
    /** Puts `next` in the place of the version that runs, which hands an answer still coming over to it. */
    async replace(next: Program & Replaceable<Version>) {
      const previous = current;
      current = next;
      // One that never came up, or does not stop, must not keep the next one out
      await previous.swapOut().catch(report);
      await bringUp().catch(report);
    }
  };
}

let live: ReturnType<typeof createLive<Running, ReturnType<typeof createWalkthrough>>> | undefined;

/** The one plugin every entrypoint talks to; called again by an edit, it runs `next` from then on. */
export function liveWalkthrough(next: ReturnType<typeof createWalkthrough>) {
  if (live === undefined) {
    live = createLive(next);
  } else {
    void live.replace(next);
  }

  return live;
}

// An edit of this file starts over with another `live`, beside which this one's plugin must not run on
import.meta.hot?.dispose(() => live?.current.swapOut());
