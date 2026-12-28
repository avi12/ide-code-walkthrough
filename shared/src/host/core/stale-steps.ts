// What happens when the files a step relies on change: the steps are marked, and rewritten when that is wanted.
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import type { TurnId } from "@/shared/src/index.ts";
import { createAutoRegeneration, createRelianceTracking } from "@/shared/src/reliance/index.ts";
import type { AgentConversation, SessionStore, WalkthroughSession } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

export interface StaleStepsOptions {
  readonly ports: Pick<HostPorts, "root" | "reliance">;
  readonly store: SessionStore;
  /** Asked late: the session is built after this, since it reports its answers here. */
  readonly session: () => WalkthroughSession;
  readonly conversation: () => AgentConversation;
  readonly settings: () => WalkthroughSettings;
  readonly publish: () => void;
}

/** Follows the files the steps rely on and rewrites the steps they leave stale. */
export function createStaleSteps({ ports, store, session, conversation, settings, publish }: StaleStepsOptions) {
  /** The switch as last acted on, so that moving it in any place, the settings page too, is acted on once. */
  let isAutoRegenerate = settings().isAutoRegenerate;
  const tracking = createRelianceTracking({
    root: ports.root,
    ports: ports.reliance,
    store,
    onStaleChange() {
      abortUndoneRewrite();
      // First, so a surface that fails to draw cannot leave the steps stale for good
      regeneration.schedule();
      publish();
    }
  });
  const regeneration = createAutoRegeneration({
    isOn: () => settings().isAutoRegenerate,
    hasGoneFile: () => tracking.goneFrom() !== undefined,
    isBusy: () => session().current.isBusy,
    regenerate() {
      // With the switch off only a removed file is a reason, so earlier steps that merely changed wait
      const stale = settings().isAutoRegenerate ? tracking.staleFrom() : tracking.goneFrom();
      if (stale !== undefined) {
        reload({
          ...stale,
          isInPlace: true
        });
      }
    }
  });

  /** A deletion or an edit undone while the agent is rewriting about it leaves nothing to rewrite. */
  function abortUndoneRewrite() {
    const turn = conversation().selfRewrittenTurn;
    const isAbandoned =
      turn !== undefined &&
      tracking.isUndone({
        turn,
        isOn: settings().isAutoRegenerate
      });
    if (isAbandoned) {
      session().cancel();
    }
  }

  /** Rewrites the steps from `step` of `turn` on, unless the agent is busy or nothing there changed. */
  function reload({ turn, step, isInPlace }: { turn: TurnId; step: number; isInPlace: boolean }) {
    if (session().current.isBusy) {
      return;
    }

    const changed = tracking.changedFrom({
      turn,
      step
    });
    if (changed === undefined) {
      return;
    }

    void session().reload({
      cursor: {
        turn,
        stepIndex: step
      },
      changed,
      isInPlace
    });
  }

  return {
    tracking,
    reload,
    /** Acts on the auto-regenerate switch if it moved since the last look. */
    followSwitch() {
      const isOn = settings().isAutoRegenerate;
      if (isOn !== isAutoRegenerate) {
        isAutoRegenerate = isOn;
        regeneration.switched();
      }
    },
    dispose() {
      tracking.dispose();
      regeneration.dispose();
    }
  };
}
