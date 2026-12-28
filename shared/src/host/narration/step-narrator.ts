import type { ClipPlayback } from "@/shared/src/host/audio/host-clip-playback.ts";
import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import { stepKeyOf } from "@/shared/src/host/views/view-builders.ts";
import type { StepSurface } from "@/shared/src/host/webview/surfaces.ts";
import { buildSubtitleSpans } from "@/shared/src/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
import { milliseconds, STEP_CLIP } from "@/shared/src/protocol/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { currentStep } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

export interface StepNarratorOptions {
  readonly narration: NarrationService;
  readonly snapshot: () => SessionSnapshot;
  readonly settings: () => WalkthroughSettings;
  readonly surface: Pick<StepSurface, "showNarration" | "showNarrationFailed">;
  readonly offHint: string;
  readonly inform: (message: string) => void;
  /** Where the audio plays when the host plays it; without it the step card gets the audio to play itself. */
  readonly playback: ClipPlayback | undefined;
}

/** Turns the current step's narration into audio for the step card; says so when narration is off. */
export async function narrateCurrentStep({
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

  if (result.kind !== SynthesisKind.SPOKEN) {
    surface.showNarrationFailed({
      key,
      message: result.reason
    });
    return;
  }

  const { clip } = result;
  if (playback !== undefined) {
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
  }

  surface.showNarration({
    key,
    mimeType: clip.mimeType,
    // Empty where the host plays it: the card then only follows the words
    audio: playback === undefined ? Buffer.from(clip.audio).toString("base64") : "",
    spans: buildSubtitleSpans({
      text: step.narration,
      words: clip.words
    }),
    starts: clip.words.map(word => milliseconds(word.offsetMilliseconds))
  });
}
