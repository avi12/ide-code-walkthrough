// The OpenAI-style request and response shapes. Pure: no network.

import { z } from "zod";

import { BuiltInAgentId, Effort } from "@/shared/src/agent-contract.ts";
import type { ApiKey, ApiProvider } from "@/shared/src/agent/api/api-types.ts";
import { scrubKey } from "@/shared/src/agent/api/api-types.ts";
import { parseJson } from "@/shared/src/agent/tools/json.ts";
import type { ModelId } from "@/shared/src/model.ts";
import {
  ollamaTagsResponseSchema,
  openaiChatResponseSchema,
  openaiModelsResponseSchema
} from "@/shared/src/walkthrough/contracts/agent-api.ts";
import type { OpenaiChatRequest } from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { modelId, validate, violationSummary } from "@/shared/src/walkthrough/index.ts";
import { SchemaResultKind } from "@/shared/src/walkthrough/model/schemas.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import { HTTP_STATUS } from "./http.ts";

export const WireResultKind = {
  PARSED: "parsed",
  MALFORMED: "malformed"
} as const;

/** What a parse of a server's reply came to. */
export type WireResult<T> =
  | {
      readonly kind: typeof WireResultKind.PARSED;
      readonly value: T;
    }
  | {
      readonly kind: typeof WireResultKind.MALFORMED;
      readonly reason: string;
    };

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
  const result = validate({
    name: "openai-chat-request",
    value: body
  });
  return result.kind === SchemaResultKind.VALID ? undefined : violationSummary({ errors: result.errors });
}

const errorBodySchema = z.object({
  error: z
    .union([z.string(), z.object({ message: z.string() }).transform(error => error.message)])
    .optional()
    .catch(undefined)
});

function parseWith<Schema extends z.ZodType, T>({
  schema,
  response,
  json,
  read
}: {
  schema: "openai-chat-response" | "openai-models-response" | "ollama-tags-response";
  response: Schema;
  json: string;
  read: (reply: z.infer<Schema>) => T;
}) {
  const root = jsonObjectSchema.safeParse(parseJson(json));
  if (!root.success) {
    return {
      kind: WireResultKind.MALFORMED,
      reason: "not a JSON object"
    } satisfies WireResult<T>;
  }

  const result = validate({
    name: schema,
    value: root.data
  });
  return (
    result.kind === SchemaResultKind.VALID
      ? {
          kind: WireResultKind.PARSED,
          value: read(response.parse(root.data))
        }
      : {
          kind: WireResultKind.MALFORMED,
          reason: violationSummary({ errors: result.errors })
        }
  ) satisfies WireResult<T>;
}

function ids(names: readonly string[]) {
  const named = names.filter(name => name.trim() !== "");
  return [...new Set(named)].flatMap(name => modelId(name) ?? []);
}

export function parseOpenAiChat(json: string) {
  return parseWith({
    schema: "openai-chat-response",
    response: openaiChatResponseSchema,
    json,
    read: ({ choices }) => choices[0]?.message.content ?? ""
  });
}

export function parseOpenAiModels(json: string) {
  return parseWith({
    schema: "openai-models-response",
    response: openaiModelsResponseSchema,
    json,
    read: ({ data }) => ids(data.map(model => model.id))
  });
}

export function parseOllamaTags(json: string) {
  return parseWith({
    schema: "ollama-tags-response",
    response: ollamaTagsResponseSchema,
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
    case HTTP_STATUS.UNAUTHORIZED:
      return `${name} rejected the API key (401). Check the key in Settings.`;
    case HTTP_STATUS.NOT_FOUND:
      return `${name} has no model "${model}" (404). Pick another model in the model picker.`;
    case HTTP_STATUS.TOO_MANY_REQUESTS:
      return `${name} is rate limiting or out of quota (429). Wait a moment and try again.`;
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
