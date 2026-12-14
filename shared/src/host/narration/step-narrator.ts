import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import { stepKeyOf } from "@/shared/src/host/views/view-builders.ts";
import type { StepSurface } from "@/shared/src/host/webview/surfaces.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
import { NarrationOutcomeKind } from "@/shared/src/node/narration/service.ts";
import { STEP_CLIP } from "@/shared/src/protocol/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { currentStep } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

import { narrationViewOf } from "./narration-view.ts";

export interface StepNarratorOptions {
  readonly narration: NarrationService;
  readonly snapshot: () => SessionSnapshot;
  readonly settings: () => WalkthroughSettings;
  readonly surface: Pick<StepSurface, "showNarration" | "showNarrationFailed">;
  readonly offHint: string;
  readonly inform: (message: string) => void;
  /** Where the audio plays when the host plays it; without it the step card gets the audio to play itself. */
  readonly playback?: ClipPlayback;
}

async function narrateCurrentStep({
  narration: service,
  snapshot,
  settings,
  surface,
  offHint,
  inform,
  playback
}: StepNarratorOptions) {
  const step = currentStep(snapshot());
  const key = stepKeyOf(snapshot());
  const { narration } = settings();
  if (step === undefined || key === undefined || step.narration.trim() === "") {
    return;
  }

  if (!narration.isEnabled) {
    inform(offHint);
    return;
  }

  const result = await service.narrate({
    text: step.narration,
    voice: narration.voice,
    rate: narration.rate
  });
  if (stepKeyOf(snapshot()) !== key) {
    return;
  }

  if (result.kind !== NarrationOutcomeKind.READY) {
    surface.showNarrationFailed({
      key,
      message: result.message
    });
    return;
  }

  const { clip } = result.outcome;
  if (playback === undefined) {
    surface.showNarration(
      narrationViewOf({
        key,
        text: step.narration,
        clip
      })
    );
    return;
  }

  const loaded = await playback.load({
    clip: STEP_CLIP,
    audio: clip.audio
  });
  if (stepKeyOf(snapshot()) !== key) {
    return;
  }

  if (loaded.kind === LoadOutcomeKind.FAILED) {
    surface.showNarrationFailed({
      key,
      message: loaded.message
    });
    return;
  }

  // The host plays it: the page only follows the words, so the audio itself stays here
  surface.showNarration(
    narrationViewOf({
      key,
      text: step.narration,
      clip: {
        ...clip,
        audio: new Uint8Array()
      }
    })
  );
}

/** Turns the current step's narration into audio for the step card; says so when narration is off. */
export function createStepNarrator(options: StepNarratorOptions) {
  return { narrateCurrentStep: () => narrateCurrentStep(options) };
}
