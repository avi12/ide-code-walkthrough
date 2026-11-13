// The OpenAI-style request and response shapes. Pure: no network.
import type { Effort } from "@/shared/src/agent-contract.ts";
import type { ModelId } from "@/shared/src/model.ts";
import { parseJson } from "@/shared/src/agent/json.ts";
import type { JsonObject } from "@/shared/src/walkthrough/index.ts";
import { isRecord, modelId, validate, violationSummary } from "@/shared/src/walkthrough/index.ts";
import type { ApiKey, ApiProvider } from "./api-types.ts";
import { scrubKey } from "./api-types.ts";
import { HTTP_STATUS } from "./http.ts";

/** What a parse of a server's reply came to. */
export type WireResult<T> =
  | { readonly kind: "parsed"; readonly value: T }
  | { readonly kind: "malformed"; readonly reason: string };

export interface OpenAiChatBody {
  readonly model: string;
  readonly messages: readonly { readonly role: "user"; readonly content: string }[];
  readonly reasoning_effort?: "low" | "medium" | "high";
}

/** The `reasoning_effort` values OpenAI accepts. */
function reasoningEffort(effort: Effort | undefined): "low" | "medium" | "high" | undefined {
  return effort === "low" || effort === "medium" || effort === "high" ? effort : undefined;
}

export function openAiChatBody(
  model: ModelId,
  prompt: string,
  provider: ApiProvider,
  effort: Effort | undefined
): OpenAiChatBody {
  const reasoning = provider.id === "openai-api" ? reasoningEffort(effort) : undefined;
  return {
    model,
    messages: [{ role: "user", content: prompt }],
    ...(reasoning === undefined ? {} : { reasoning_effort: reasoning })
  };
}

/** Why a built request body breaks its schema, or undefined when it fits. A violation is a bug in the builder. */
export function openAiChatBodyViolation(body: unknown): string | undefined {
  const result = validate("openai-chat-request", body);
  return result.kind === "valid" ? undefined : violationSummary(result.errors);
}

function parseWith<T>(
  schema: "openai-chat-response" | "openai-models-response" | "ollama-tags-response",
  json: string,
  read: (root: JsonObject) => T
): WireResult<T> {
  const root = parseJson(json);
  if (!isRecord(root)) {
    return { kind: "malformed", reason: "not a JSON object" };
  }
  const result = validate(schema, root);
  return result.kind === "valid"
    ? { kind: "parsed", value: read(root) }
    : { kind: "malformed", reason: violationSummary(result.errors) };
}

function itemsOf(root: JsonObject, field: string): readonly unknown[] {
  const items = root[field];
  return Array.isArray(items) ? items : [];
}

function ids(items: readonly unknown[], field: string): ModelId[] {
  const names = items.flatMap((item) => {
    const name = isRecord(item) ? item[field] : undefined;
    return typeof name === "string" && name.trim() !== "" ? [name] : [];
  });
  return [...new Set(names)].flatMap((name) => modelId(name) ?? []);
}

export function parseOpenAiChat(json: string): WireResult<string> {
  return parseWith(
    "openai-chat-response",
    json,
    (root) => {
      const first = itemsOf(root, "choices")[0];
      const message = isRecord(first) ? first["message"] : undefined;
      const content = isRecord(message) ? message["content"] : undefined;
      return typeof content === "string" ? content : "";
    }
  );
}

export function parseOpenAiModels(json: string): WireResult<ModelId[]> {
  return parseWith("openai-models-response", json, (root) => ids(itemsOf(root, "data"), "id"));
}

export function parseOllamaTags(json: string): WireResult<ModelId[]> {
  return parseWith("ollama-tags-response", json, (root) => ids(itemsOf(root, "models"), "name"));
}

/** The `error.message` of an error body, or undefined when the body has none. */
export function openAiErrorMessage(json: string): string | undefined {
  const root = parseJson(json);
  if (!isRecord(root)) {
    return undefined;
  }
  const error = root["error"];
  const text = isRecord(error) ? error["message"] : error;
  return typeof text === "string" && text.trim() !== "" ? text.trim() : undefined;
}

/** The words for a failed call. Never includes `key`: servers sometimes echo it. */
export function openAiFailure(
  provider: ApiProvider,
  status: number,
  body: string,
  model: ModelId,
  key: ApiKey | undefined
): string {
  const name = provider.displayName;
  const detail = openAiErrorMessage(body);
  switch (status) {
    case HTTP_STATUS.unauthorized:
      return `${name} rejected the API key (401). Check the key in Settings.`;
    case HTTP_STATUS.notFound:
      return `${name} has no model "${model}" (404). Pick another model in the model picker.`;
    case HTTP_STATUS.tooManyRequests:
      return `${name} is rate limiting or out of quota (429). Wait a moment and try again.`;
    default:
      return `${name} failed with HTTP ${status}${detail === undefined ? "" : `: ${scrubKey(detail, key)}`}`;
  }
}
