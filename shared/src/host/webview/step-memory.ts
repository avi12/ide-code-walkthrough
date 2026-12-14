import type { StepSurface } from "@/shared/src/host/webview/surfaces.ts";
import type { ClipStateView, NarrationFailedView, NarrationView, StepView } from "@/shared/src/protocol/index.ts";

/** The step card's surface: remembers the step, so a card that has just loaded gets it back. */
export function createStepMemory(surface: StepSurface) {
  let lastStep: StepView | undefined;

  return {
    showStep(view: StepView) {
      lastStep = view;
      surface.showStep(view);
    },
    showNarration(view: NarrationView) {
      surface.showNarration(view);
    },
    showNarrationFailed(view: NarrationFailedView) {
      surface.showNarrationFailed(view);
    },
    showClip(view: ClipStateView) {
      surface.showClip(view);
    },
    focusReply() {
      surface.focusReply();
    },
    /** Sends the current step again, for a card that has just loaded. */
    resend() {
      if (lastStep !== undefined) {
        surface.showStep(lastStep);
      }
    },
    /** The walkthrough ended: forget the step. */
    close() {
      lastStep = undefined;
    }
  };
}

/** The remembering step surface: what `createStepMemory` returns. */
export type StepMemory = ReturnType<typeof createStepMemory>;
