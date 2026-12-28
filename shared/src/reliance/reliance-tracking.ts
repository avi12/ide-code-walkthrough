import type { ReliedPath, Stale, TurnId, Walkthrough, WalkthroughStep } from "@/shared/src/index.ts";
import type { StaleFromView } from "@/shared/src/protocol/index.ts";
import type { Answered } from "@/shared/src/session/agent/agent-conversation.ts";
import type { SessionStore } from "@/shared/src/session/state/session-store.ts";
import { currentStep, walkthroughOf } from "@/shared/src/session/state/snapshot.ts";
import type { SessionSnapshot } from "@/shared/src/session/state/snapshot.ts";

import { createLocator } from "./locator.ts";
import type { FileChanges, FileHasher, ReferenceFinder } from "./reliance-ports.ts";
import { createRelianceResolver } from "./reliance-resolver.ts";
import { createStaleWatcher } from "./stale-watcher.ts";

export interface ReliancePorts {
  readonly references: ReferenceFinder;
  readonly hasher: FileHasher;
  readonly changes: FileChanges;
}

interface TurnStale {
  readonly turn: TurnId;
  readonly stale: Stale;
}

interface Tracked {
  readonly turn: TurnId;
  readonly walkthrough: Walkthrough;
}

/** The walkthrough on screen and its turn; undefined when none is. */
function shownWalkthrough(snapshot: SessionSnapshot) {
  const turn = snapshot.cursor?.turn;
  const walkthrough =
    turn === undefined
      ? undefined
      : walkthroughOf({
          snapshot,
          turn
        });
  return turn === undefined || walkthrough === undefined
    ? undefined
    : {
        turn,
        walkthrough
      };
}

/** A report of what changed from `stale`'s step of `turn`, as the chat shows it. */
function reportOf({ turn, stale }: TurnStale) {
  return {
    turn,
    step: stale.stepIndex,
    changed: stale.changed
  } satisfies StaleFromView;
}

/** What each step of the shown walkthrough relies on, and which of it has changed since the answer. */
export function createRelianceTracking({
  root,
  ports,
  store,
  onStaleChange
}: {
  root: string | undefined;
  ports: ReliancePorts;
  store: SessionStore;
  onStaleChange: () => void;
}) {
  const locator = createLocator(root);
  async function isGone(file: string) {
    return (await ports.hasher.hash(locator.absolute(file)).catch(() => undefined)) === undefined;
  }
  const resolver = createRelianceResolver({
    references: ports.references,
    hasher: ports.hasher,
    locator
  });
  let shownStep: WalkthroughStep | undefined;
  let stale: TurnStale | undefined;
  let tracked: Tracked | undefined;
  const watcher = createStaleWatcher({
    hasher: ports.hasher,
    locator,
    changes: ports.changes,
    onStale(found) {
      const turn = tracked?.turn;
      stale =
        found === undefined || turn === undefined
          ? undefined
          : {
              turn,
              stale: found
            };
      onStaleChange();
    }
  });

  /** Starts watching the walkthrough on screen, when it is not the one already watched. */
  function watch(snapshot: SessionSnapshot) {
    const shown = shownWalkthrough(snapshot);
    if (shown?.walkthrough === tracked?.walkthrough) {
      return;
    }

    tracked = shown;
    stale = undefined;
    void watcher.track(shown?.walkthrough.steps ?? []);
  }

  /**
   * A deletion can be missed, and a regeneration can fail with no later file event to retry it. Only what the answer
   * was written from counts as changed, so a new answer naming a missing file is not regenerated again.
   */
  async function recheckIfGone(step: WalkthroughStep | undefined) {
    if (step === undefined || !(await isGone(step.file))) {
      return;
    }

    await watcher.recheck((step.reliesOn ?? []).map(reliance => reliance.path));
  }

  /** What the chat shows as "code changed, reload from step n"; undefined while nothing is stale. */
  function staleFrom() {
    return stale === undefined ? undefined : reportOf(stale);
  }

  /** Like `staleFrom`, but from the first step whose own file was removed; undefined while none was. */
  function goneFrom() {
    const gone = watcher.gone();
    const turn = tracked?.turn;
    return gone === undefined || turn === undefined
      ? undefined
      : reportOf({
          turn,
          stale: gone
        });
  }

  return {
    /** Follows what is on screen: watches its walkthrough, and checks a newly shown step whose file is gone. */
    track(snapshot: SessionSnapshot) {
      watch(snapshot);

      const step = currentStep(snapshot);
      if (step !== shownStep) {
        shownStep = step;
        void recheckIfGone(step);
      }
    },
    staleFrom,
    goneFrom,
    /** The files changed from `step` of `turn`, when a report on screen starts there. */
    changedFrom({ turn, step }: { turn: TurnId; step: number }) {
      return [staleFrom(), goneFrom()].find(from => from?.turn === turn && from.step === step)?.changed satisfies
        | readonly ReliedPath[]
        | undefined;
    },
    /**
     * Whether a rewrite of `turn` has lost its reason, the files being back as the steps know them. With the switch
     * off, a removed file was the only reason.
     */
    isUndone({ turn, isOn }: { turn: TurnId; isOn: boolean }) {
      const from = isOn ? staleFrom() : goneFrom();
      return turn === tracked?.turn && from === undefined;
    },
    /**
     * Works out what the steps an answer wrote rely on (the rewritten ones, else those of the latest turn), and stores
     * it in the walkthrough.
     */
    async resolveReliance({ snapshot, askedAt, rewritten }: Pick<Answered, "snapshot" | "askedAt" | "rewritten">) {
      const turn = rewritten?.turn ?? snapshot.turns.at(-1)?.id;
      const walkthrough =
        turn === undefined
          ? undefined
          : walkthroughOf({
              snapshot,
              turn
            });
      if (turn === undefined || walkthrough === undefined) {
        return;
      }

      const lacking = walkthrough.steps.slice(rewritten?.fromIndex ?? 0).filter(step => step.reliesOn === undefined);
      if (lacking.length === 0) {
        return;
      }

      const resolved = await resolver.resolve({
        steps: lacking,
        askedAt
      });
      const current = walkthroughOf({
        snapshot: store.current,
        turn
      });
      if (current !== undefined) {
        store.replaceWalkthrough({
          turn,
          walkthrough: {
            ...current,
            steps: current.steps.map(step => resolved[lacking.indexOf(step)] ?? step)
          }
        });
      }
    },
    dispose() {
      watcher.dispose();
    }
  };
}

/** One reliance tracking. */
export type RelianceTracking = ReturnType<typeof createRelianceTracking>;
