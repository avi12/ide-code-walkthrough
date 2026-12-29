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

/**
 * The `walkthrough` block without what its steps hold: a violation here makes the whole block prose, while a step that
 * does not match is dropped.
 */
export const walkthroughEnvelopeSchema = z.looseObject({
  title: z.string().optional(),
  summary: z.string().optional(),
  steps: z.array(z.unknown()).min(1)
});

const anyToolSchema = z.looseObject({
  path: z.string().optional(),
  startLine: lineNumberSchema.optional(),
  endLine: lineNumberSchema.optional(),
  pattern: nonEmptyStringSchema.optional(),
  glob: z.string().optional()
});

/** The `tool` a reply's JSON names. */
export const ToolName = {
  LIST: "list",
  READ: "read",
  GREP: "grep"
} as const;

/** One call of the `tools` block; one that does not match is rejected alone. */
export const toolCallSchema = z.discriminatedUnion("tool", [
  anyToolSchema.extend({
    tool: z.literal(ToolName.LIST)
  }),
  anyToolSchema.extend({
    tool: z.literal(ToolName.READ),
    path: z.string()
  }),
  anyToolSchema.extend({
    tool: z.literal(ToolName.GREP),
    pattern: nonEmptyStringSchema
  })
]);
