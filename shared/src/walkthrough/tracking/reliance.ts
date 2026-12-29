// Which steps rest on code that has changed since the walkthrough was written, and how a reload replaces them.
import { brand } from "@/shared/src/brand.ts";
import { HASH_HEX_LENGTH } from "@/shared/src/model.ts";
import type { ContentHash, ReliedPath, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";

/**
 * Stands for a file that changed while the agent was answering: which version it read is not known, and no content has
 * this hash, so the file counts as changed.
 */
export const UNKNOWN_HASH = brand<ContentHash>("0".repeat(HASH_HEX_LENGTH));

export interface Stale {
  /** The earliest step with a changed file; a reload starts here. */
  readonly stepIndex: number;
  /** The files that changed, among everything that step and the steps after it rely on. */
  readonly changed: readonly ReliedPath[];
}

/** What each relied-on path holds now; a path that is missing (deleted or unreadable) is absent. */
export type CurrentHashes = ReadonlyMap<ReliedPath, ContentHash>;

function changedFiles({ step, currentHashes }: { step: WalkthroughStep; currentHashes: CurrentHashes }) {
  return (step.reliesOn ?? [])
    .filter(reliance => currentHashes.get(reliance.path) !== reliance.hash)
    .map(reliance => reliance.path);
}

/** The first step whose files changed, or `undefined`. A step saved without `reliesOn` is never stale. */
export function earliestStaleStep({
  steps,
  currentHashes
}: {
  steps: readonly WalkthroughStep[];
  currentHashes: CurrentHashes;
}) {
  const index = steps.findIndex(
    step =>
      changedFiles({
        step,
        currentHashes
      }).length > 0
  );
  return index === -1 ? undefined : index;
}

/** {@link earliestStaleStep} plus every changed file from that step on. */
export function findStale({
  steps,
  currentHashes
}: {
  steps: readonly WalkthroughStep[];
  currentHashes: CurrentHashes;
}) {
  const stepIndex = earliestStaleStep({
    steps,
    currentHashes
  });
  if (stepIndex === undefined) {
    return undefined;
  }

  const changed = new Set<ReliedPath>();
  for (const step of steps.slice(stepIndex)) {
    for (const path of changedFiles({
      step,
      currentHashes
    })) {
      changed.add(path);
    }
  }
  return {
    stepIndex,
    changed: [...changed]
  } satisfies Stale | undefined;
}

/** Each relied-on path with the earliest step that relies on it: the index a file event looks a path up in. */
export function earliestStepByPath(steps: readonly WalkthroughStep[]) {
  const index = new Map<ReliedPath, number>();
  for (const [stepIndex, step] of steps.entries()) {
    for (const { path } of step.reliesOn ?? []) {
      if (!index.has(path)) {
        index.set(path, stepIndex);
      }
    }
  }
  return index satisfies ReadonlyMap<ReliedPath, number>;
}

/**
 * The walkthrough with the steps before `fromIndex` kept and the rest replaced; a rewritten step keeps its thread.
 * A `heading` with a title or summary replaces that one; a blank one leaves it.
 */
export function spliceSteps({
  walkthrough,
  fromIndex,
  replacement,
  heading
}: {
  walkthrough: Walkthrough;
  fromIndex: number;
  replacement: readonly WalkthroughStep[];
  heading?: Pick<Walkthrough, "title" | "summary"> | undefined;
}) {
  return {
    ...walkthrough,
    title: heading?.title.trim() || walkthrough.title,
    summary: heading?.summary.trim() || walkthrough.summary,
    steps: [
      ...walkthrough.steps.slice(0, fromIndex),
      ...replacement.map(step => {
        const earlier = walkthrough.steps
          .slice(fromIndex)
          .find(candidate => candidate.file === step.file && candidate.title === step.title);
        return earlier?.thread === undefined
          ? step
          : {
              ...step,
              thread: earlier.thread
            };
      })
    ]
  } satisfies Walkthrough;
}
