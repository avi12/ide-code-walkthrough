// The fenced blocks an agent is asked to write: the walkthrough, and the tool calls of a chat model.
import { z } from "zod";

import { lineNumberSchema } from "@/shared/src/model.ts";

import { nonEmptyStringSchema } from "./json.ts";

const focusRangeSchema = z.looseObject({
  startLine: lineNumberSchema,
  endLine: lineNumberSchema.optional()
});
export type FocusRange = z.infer<typeof focusRangeSchema>;

export const walkthroughBlockStepSchema = focusRangeSchema.extend({
  file: nonEmptyStringSchema,
  title: z.string(),
  explanation: z.string(),
  mermaid: z.string().optional(),
  narration: z.string().optional(),
  area: z.string().optional(),
  focus: z.array(focusRangeSchema).optional()
});
export type WalkthroughBlockStep = z.infer<typeof walkthroughBlockStepSchema>;

/** The block without what its steps hold: a violation here makes the whole block prose. */
export const walkthroughEnvelopeSchema = z.looseObject({
  title: z.string().optional(),
  summary: z.string().optional(),
  steps: z.array(z.unknown()).min(1)
});

/** The `walkthrough` block. A step that does not match is dropped. */
export const walkthroughBlockSchema = walkthroughEnvelopeSchema.extend({
  steps: z.array(walkthroughBlockStepSchema).min(1)
});

const anyToolSchema = z.looseObject({
  path: z.string().optional(),
  startLine: lineNumberSchema.optional(),
  endLine: lineNumberSchema.optional(),
  pattern: nonEmptyStringSchema.optional(),
  glob: z.string().optional()
});

export const toolCallSchema = z.discriminatedUnion("tool", [
  anyToolSchema.extend({
    tool: z.literal("list")
  }),
  anyToolSchema.extend({
    tool: z.literal("read"),
    path: z.string()
  }),
  anyToolSchema.extend({
    tool: z.literal("grep"),
    pattern: nonEmptyStringSchema
  })
]);

/** The `tools` block (a lone object is read as a one-element array). A call that does not match is rejected alone. */
export const toolCallsSchema = z.array(toolCallSchema);
