/** How long the code must stay unchanged before it is rewritten about: an agent edits several files in a row. */
export const SETTLE_MS = 5_000;

export interface AutoRegenerationPorts {
  isOn(): boolean;
  /** A step's own file was removed, so it has nothing left to show: it is rewritten with the switch off too. */
  hasGoneFile(): boolean;
  isBusy(): boolean;
  /** Rewrites the stale steps, when there are any. */
  regenerate(): void;
}

/** Regenerates stale steps by itself once the code has settled and the agent is free. */
export function createAutoRegeneration(ports: AutoRegenerationPorts) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function isDue() {
    return ports.isOn() || ports.hasGoneFile();
  }

  function dispose() {
    clearTimeout(timer);
    timer = undefined;
  }

  function schedule() {
    dispose();

    if (!isDue()) {
      return;
    }

    timer = setTimeout(() => {
      if (ports.isBusy()) {
        schedule();
      } else if (isDue()) {
        ports.regenerate();
      }
    }, SETTLE_MS);
  }

  return {
    /** The user moved the switch. Turning it on asks for what is already stale now, with no settling to wait for. */
    switched() {
      dispose();

      if (ports.isBusy()) {
        schedule();
      } else if (isDue()) {
        ports.regenerate();
      }
    },
    /** Something became stale: look again after the code settles. */
    schedule,
    dispose
  };
}

/** One auto regeneration. */
export type AutoRegeneration = ReturnType<typeof createAutoRegeneration>;
