// The request and response bodies of the model APIs. A request is strict, so nothing unmeant is sent; a response is
// loose, since only the fields read are listed.
import { z } from "zod";

import { integerSchema, nonEmptyStringSchema } from "./json.ts";

const MIN_THINKING_BUDGET = 1024;

/** The body of POST /v1/messages. The thinking budget must also stay below `max_tokens`, which the sender checks. */
export const anthropicMessageRequestSchema = z.strictObject({
  model: nonEmptyStringSchema,
  max_tokens: integerSchema.min(1),
  thinking: z
    .strictObject({
      type: z.literal("enabled"),
      budget_tokens: integerSchema.min(MIN_THINKING_BUDGET)
    })
    .optional(),
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant"]),
        content: nonEmptyStringSchema
      })
    )
    .min(1)
});
export type AnthropicMessageRequest = z.infer<typeof anthropicMessageRequestSchema>;

/** Only the content blocks matter; a block other than text (thinking, tool_use) is skipped. */
export const anthropicMessageResponseSchema = z.looseObject({
  content: z.array(
    z.looseObject({
      type: z.string(),
      text: z.string().optional()
    })
  )
});

/** The /chat/completions body: one user message, and `reasoning_effort` only for OpenAI. */
export const openaiChatRequestSchema = z.strictObject({
  model: nonEmptyStringSchema,
  messages: z
    .array(
      z.strictObject({
        role: z.literal("user"),
        content: z.string()
      })
    )
    .min(1),
  reasoning_effort: z.enum(["low", "medium", "high"]).optional()
});
export type OpenaiChatRequest = z.infer<typeof openaiChatRequestSchema>;

/** The part of a /chat/completions reply that is read: the first choice's text. */
export const openaiChatResponseSchema = z.looseObject({
  choices: z
    .array(
      z.looseObject({
        message: z.looseObject({
          content: z.string()
        })
      })
    )
    .min(1)
});

/** A GET /models reply: the models a server offers. */
export const openaiModelsResponseSchema = z.looseObject({
  data: z.array(
    z.looseObject({
      id: nonEmptyStringSchema
    })
  )
});

/** A GET /api/tags reply: the models Ollama has installed. */
export const ollamaTagsResponseSchema = z.looseObject({
  models: z.array(
    z.looseObject({
      name: nonEmptyStringSchema
    })
  )
});
