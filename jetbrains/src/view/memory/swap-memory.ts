import type { StepView } from "@ide-code-walkthrough/shared/protocol";

/** How long after a component went away its successor still counts as the same one */
const SWAPPED_WITHIN_MS = 2000;

/**
 * What a development server's swap of a component would reset: the old instance leaves it, the new one takes it up.
 * It lives in this module, which a swap of the components that use it does not run again.
 */
function createSwapMemory<Kept>() {
  const left = new Map<
    string,
    {
      value: Kept;
      leftAt: number;
    }
  >();
  return {
    keep({ name, value }: { name: string; value: Kept }) {
      left.set(name, {
        value,
        leftAt: Date.now()
      });
    },
    take(name: string) {
      const last = left.get(name);
      return last && Date.now() - last.leftAt < SWAPPED_WITHIN_MS ? last.value : undefined;
    }
  };
}

let leftRun: unknown;

/** The answer still coming when the whole plugin is swapped, which the next one goes on with. */
export const leftRuns = {
  keep(run: unknown) {
    leftRun = run;
  },
  take() {
    const run = leftRun;
    leftRun = undefined;
    return run;
  }
};

/** Whether each popup was open, by its button's name */
export const openPopups = createSwapMemory<boolean>();
/** The step the card showed, so a new card is not blank while it asks the host again */
export const shownSteps = createSwapMemory<StepView | undefined>();
