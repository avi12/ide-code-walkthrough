// Which clip of audio a message is about: the host plays one at a time, the pages only ask and show.
import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";
import type { TurnId } from "@/shared/src/model.ts";

export const STEP_CLIP = "step";
/** The sample a voice is heard by right after it is picked. */
export const PREVIEW_CLIP = "preview";
const ANSWER_CLIP_PATTERN = /^answer-\d+$/u;

/** The narration of the step card, the voice preview, or the reading aloud of one answer. */
export const clipIdSchema = z.custom<typeof STEP_CLIP | typeof PREVIEW_CLIP | `answer-${number}`>(
  value =>
    value === STEP_CLIP ||
    value === PREVIEW_CLIP ||
    (typeof value === "string" && ANSWER_CLIP_PATTERN.test(value))
);
export type ClipId = z.infer<typeof clipIdSchema>;

/** What the host says of the clip it plays; the page mirrors it. */
export const clipStateSchema = z.object({
  clip: clipIdSchema,
  isPlaying: z.boolean(),
  isEnded: z.boolean(),
  positionMs: z.number()
});
export type ClipStateView = Readonly<z.infer<typeof clipStateSchema>>;

/** The clip that reads the answer in `turn` aloud. */
export function answerClip(turn: TurnId) {
  return `answer-${turn}` satisfies ClipId;
}

/** Whether a value that crossed the boundary names a clip. */
export const isClipId = createGuard(clipIdSchema);
