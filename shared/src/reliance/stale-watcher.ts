import { earliestStepByPath, findStale } from "@/shared/src/index.ts";
import type { ContentHash, ReliedPath, Stale, WalkthroughStep } from "@/shared/src/index.ts";

import type { Locator } from "./locator.ts";
import { mapLimit } from "./map-limit.ts";
import type { AbsolutePath, FileChanges, FileHasher } from "./reliance-ports.ts";

export const DEBOUNCE_MS = 800;
const HASH_CONCURRENCY = 16;

export interface StaleWatcherDeps {
  readonly hasher: FileHasher;
  readonly locator: Locator;
  readonly changes: FileChanges;
  readonly onStale: (stale: Stale | undefined) => void;
  readonly delayMs?: number;
}

/** What is stale from the first step whose own file is gone; undefined while every step still has its file. */
function findGone({
  steps,
  hashes,
  locator
}: {
  steps: readonly WalkthroughStep[];
  hashes: ReadonlyMap<ReliedPath, ContentHash>;
  locator: Locator;
}) {
  const index = steps.findIndex(step =>
    (step.reliesOn ?? []).some(
      ({ path }) => !hashes.has(path) && locator.absolute(path) === locator.absolute(step.file)
    )
  );
  if (index === -1) {
    return undefined;
  }

  const stale = findStale({
    steps: steps.slice(index),
    currentHashes: hashes
  });
  return stale === undefined
    ? undefined
    : ({
        stepIndex: index,
        changed: stale.changed
      } satisfies Stale);
}

/**
 * Watches every file the current walkthrough relies on. A file event looks the path up in an index, rehashes
 * only that file and compares content hashes, so a save that leaves the bytes alone flags nothing.
 */
export function createStaleWatcher(deps: StaleWatcherDeps) {
  const { hasher, locator, changes, onStale } = deps;
  let steps: readonly WalkthroughStep[] = [];
  /** From the first step whose own file is gone, as of the last report. */
  let gone: Stale | undefined;
  let index: ReadonlyMap<ReliedPath, number> = new Map();
  let hashes = new Map<ReliedPath, ContentHash>();
  const dirty = new Set<ReliedPath>();
  let subscription: { dispose(): void } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  /** The first hashing of what is tracked: a report before it ends would call every unread file changed. */
  let initial: Promise<void> = Promise.resolve();

  function reset() {
    generation += 1;
    clearTimeout(timer);
    timer = undefined;
    subscription?.dispose();
    subscription = undefined;
    dirty.clear();
    hashes = new Map();
    steps = [];
    gone = undefined;
    index = new Map();
  }

  async function rehash(paths: readonly ReliedPath[]) {
    const found = await mapLimit({
      items: paths,
      limit: HASH_CONCURRENCY,
      run: path => hasher.hash(locator.absolute(path)).catch(() => undefined)
    });
    for (const [position, path] of paths.entries()) {
      const hash = found[position];
      if (hash === undefined) {
        hashes.delete(path);
      } else {
        hashes.set(path, hash);
      }
    }
  }

  function report() {
    gone = findGone({
      steps,
      hashes,
      locator
    });
    onStale(
      findStale({
        steps,
        currentHashes: hashes
      })
    );
  }

  /** Rehashes the files that changed since the last check, now rather than after the delay. */
  async function flush() {
    clearTimeout(timer);
    timer = undefined;
    const flushGeneration = generation;
    const paths = [...dirty];
    dirty.clear();
    await initial;
    await rehash(paths);

    if (flushGeneration === generation) {
      report();
    }
  }

  function onChange(file: AbsolutePath) {
    const path = locator.relied(file);
    if (!index.has(path)) {
      return;
    }

    dirty.add(path);
    clearTimeout(timer);
    timer = setTimeout(() => {
      void flush();
    }, deps.delayMs ?? DEBOUNCE_MS);
  }

  return {
    /** Starts watching `next` (replacing what was watched), hashes their files once and reports. */
    async track(next: readonly WalkthroughStep[]) {
      reset();
      steps = next;
      index = earliestStepByPath(next);
      const paths = [...index.keys()];
      const trackGeneration = generation;
      if (paths.length === 0) {
        onStale(undefined);
        return;
      }

      subscription = changes.watch({
        files: paths.map(path => locator.absolute(path)),
        onChange
      });
      initial = rehash(paths);
      await initial;

      if (trackGeneration === generation) {
        report();
      }
    },
    /** Rehashes `paths` now and reports, for a change that no file event told of. */
    async recheck(paths: readonly ReliedPath[]) {
      for (const path of paths) {
        if (index.has(path)) {
          dirty.add(path);
        }
      }
      await flush();
    },
    flush,
    /** What is stale from the first step whose own file was removed; undefined while every step still has its file. */
    gone: () => gone,
    dispose: reset
  };
}

/** One stale watcher. */
export type StaleWatcher = ReturnType<typeof createStaleWatcher>;
