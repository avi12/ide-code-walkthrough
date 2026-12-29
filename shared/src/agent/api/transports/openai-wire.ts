// The OpenAI-style request and response shapes. Pure: no network.

import { z } from "zod";

import { BuiltInAgentId, Effort } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { scrubKey } from "@/shared/src/agent/api/api-types.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { fail, ok } from "@/shared/src/brand.ts";
import type { Result } from "@/shared/src/brand.ts";
import type { ModelId } from "@/shared/src/model.ts";
import {
  ollamaTagsResponseSchema,
  openaiChatRequestSchema,
  openaiChatResponseSchema,
  openaiModelsResponseSchema
} from "@/shared/src/walkthrough/contracts/agent-api.ts";
import type { OpenaiChatRequest } from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { modelId } from "@/shared/src/walkthrough/index.ts";
import { checkValue } from "@/shared/src/walkthrough/model/schemas.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { HttpStatus } from "./http.ts";

export type OpenAiChatBody = Readonly<OpenaiChatRequest>;

/** The `reasoning_effort` values OpenAI accepts. */
const REASONING_EFFORTS = [Effort.LOW, Effort.MEDIUM, Effort.HIGH] as const;

function reasoningEffort(effort: Effort | undefined) {
  return REASONING_EFFORTS.find(candidate => candidate === effort);
}

export function openAiChatBody({
  model,
  prompt,
  provider,
  effort
}: {
  model: ModelId;
  prompt: string;
  provider: ApiProvider;
  effort: Effort | undefined;
}) {
  const reasoning = provider.id === BuiltInAgentId.OPENAI_API ? reasoningEffort(effort) : undefined;
  return {
    model,
    messages: [
      {
        role: "user",
        content: prompt
      }
    ],
    ...(reasoning === undefined ? {} : { reasoning_effort: reasoning })
  } satisfies OpenAiChatBody;
}

/** Why a built request body breaks its schema, or undefined when it fits. A violation is a bug in the builder. */
export function openAiChatBodyViolation(body: unknown) {
  const result = checkValue({
    schema: openaiChatRequestSchema,
    value: body
  });
  return result.ok ? undefined : result.error;
}

const errorBodySchema = z.object({
  error: z
    .union([z.string(), z.object({ message: z.string() }).transform(error => error.message)])
    .optional()
    .catch(undefined)
});

/** What `read` takes from a server's reply that fits `schema`, or why it does not. */
function parseWith<Schema extends z.ZodType, T>({
  schema,
  json,
  read
}: {
  schema: Schema;
  json: string;
  read: (reply: z.infer<Schema>) => T;
}) {
  const root = jsonObjectSchema.safeParse(parseJson(json));
  if (!root.success) {
    return fail("not a JSON object");
  }

  const result = checkValue({
    schema,
    value: root.data
  });
  return (result.ok ? ok(read(result.value)) : result) satisfies Result<T>;
}

function ids(names: readonly string[]) {
  const named = names.filter(name => name.trim() !== "");
  return [...new Set(named)].flatMap(name => modelId(name) ?? []);
}

export function parseOpenAiChat(json: string) {
  return parseWith({
    schema: openaiChatResponseSchema,
    json,
    read: ({ choices }) => choices[0]?.message.content ?? ""
  });
}

export function parseOpenAiModels(json: string) {
  return parseWith({
    schema: openaiModelsResponseSchema,
    json,
    read: ({ data }) => ids(data.map(model => model.id))
  });
}

export function parseOllamaTags(json: string) {
  return parseWith({
    schema: ollamaTagsResponseSchema,
    json,
    read: ({ models }) => ids(models.map(model => model.name))
  });
}

/** The `error.message` of an error body, or undefined when the body has none. */
export function openAiErrorMessage(json: string) {
  const text = errorBodySchema.safeParse(parseJson(json)).data?.error?.trim();
  return text === "" ? undefined : text;
}

/** The words for a failed call. Never includes `key`: servers sometimes echo it. */
export function openAiFailure({
  provider,
  status,
  body,
  model,
  key
}: {
  provider: ApiProvider;
  status: number;
  body: string;
  model: ModelId;
  key: ApiKey | undefined;
}) {
  const name = provider.displayName;
  const detail = openAiErrorMessage(body);
  switch (status) {
    case HttpStatus.UNAUTHORIZED:
      return `${name} rejected the API key (${status}). Check the key in Settings.`;
    case HttpStatus.NOT_FOUND:
      return `${name} has no model "${model}" (${status}). Pick another model in the model picker.`;
    case HttpStatus.TOO_MANY_REQUESTS:
      return `${name} is rate limiting or out of quota (${status}). Wait a moment and try again.`;
    default:
      return `${name} failed with HTTP ${status}${
        detail === undefined
          ? ""
          : `: ${scrubKey({
              text: detail,
              key
            })}`
      }`;
  }
}
