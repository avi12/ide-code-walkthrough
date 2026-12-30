import { LoadOutcomeKind } from "@/shared/src/host/audio/host-clip-playback.ts";
import type { HostPorts } from "@/shared/src/host/host-ports.ts";
import { stepKeyOf } from "@/shared/src/host/views/view-builders.ts";
import { buildSubtitleSpans } from "@/shared/src/index.ts";
import { SynthesisKind } from "@/shared/src/narration/speech/types.ts";
import type { NarrationService } from "@/shared/src/node/index.ts";
import { milliseconds, STEP_CLIP } from "@/shared/src/protocol/index.ts";
import type { SessionSnapshot } from "@/shared/src/session/index.ts";
import { currentStep } from "@/shared/src/session/index.ts";
import type { WalkthroughSettings } from "@/shared/src/settings/index.ts";

/** Turns the current step's narration into audio for the step card; says so when narration is off. */
export async function narrateCurrentStep({
  ports: { step: surface, hints, notifier, audio: playback },
  narration: service,
  snapshot,
  settings
}: {
  /** Without `audio`, the host's own playback, the step card gets the audio to play itself. */
  ports: Pick<HostPorts, "step" | "hints" | "notifier" | "audio">;
  narration: Pick<NarrationService, "narrate">;
  snapshot: () => SessionSnapshot;
  settings: () => WalkthroughSettings;
}) {
  const step = currentStep(snapshot());
  const key = stepKeyOf(snapshot());
  const { narration } = settings();
  if (step === undefined || key === undefined || step.narration.trim() === "") {
    return;
  }

  if (!narration.isEnabled) {
    notifier.info(hints.narrationOff);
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
