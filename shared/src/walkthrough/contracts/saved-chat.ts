// A chat's turns as stored in the recents list: the shape only; `recents.ts` turns it into the model.
import { z } from "zod";

import { contentHashSchema, lineNumberSchema } from "@/shared/src/model.ts";

import { integerSchema, nonEmptyStringSchema } from "./json.ts";

const savedRangeSchema = z.looseObject({
  start: lineNumberSchema,
  end: lineNumberSchema
});
export type SavedRange = z.infer<typeof savedRangeSchema>;

const savedRelianceSchema = z.strictObject({
  path: nonEmptyStringSchema,
  hash: contentHashSchema
});
export type SavedReliance = z.infer<typeof savedRelianceSchema>;

const savedMessageSchema = z.looseObject({
  role: z.string(),
  text: z.string()
});
export type SavedMessage = z.infer<typeof savedMessageSchema>;

const savedStepSchema = savedRangeSchema.extend({
  file: z.string(),
  title: z.string(),
  explanation: z.string(),
  mermaid: z.string().optional(),
  narration: z.string(),
  area: z.string().optional(),
  focus: z.array(savedRangeSchema).optional(),
  reliesOn: z.array(savedRelianceSchema).optional(),
  thread: z.array(savedMessageSchema).optional()
});
export type SavedStep = z.infer<typeof savedStepSchema>;

const savedWalkthroughSchema = z.looseObject({
  title: z.string(),
  summary: z.string(),
  steps: z.array(savedStepSchema)
});
export type SavedWalkthrough = z.infer<typeof savedWalkthroughSchema>;

const savedTurnSchema = z.looseObject({
  id: integerSchema,
  role: z.string(),
  text: z.string(),
  walkthrough: savedWalkthroughSchema.optional()
});
export type SavedTurn = z.infer<typeof savedTurnSchema>;

export const savedChatSchema = z.array(savedTurnSchema);
