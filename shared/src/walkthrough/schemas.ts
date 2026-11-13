import addFormats from "ajv-formats";
// Validates JSON against the schema files in `resources/schemas/` (draft 2020-12). The files are the one place a
// wire shape is written down; this registry is the one place their names are listed.
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ValidateFunction } from "ajv/dist/2020.js";

import anthropicMessageRequest from "@/shared/resources/schemas/anthropic-message-request.schema.json" with { type: "json" };
import anthropicMessageResponse from "@/shared/resources/schemas/anthropic-message-response.schema.json" with { type: "json" };
import bridgePairRequest from "@/shared/resources/schemas/bridge-pair-request.schema.json" with { type: "json" };
import bridgePairResponse from "@/shared/resources/schemas/bridge-pair-response.schema.json" with { type: "json" };
import bridgeReportRequest from "@/shared/resources/schemas/bridge-report-request.schema.json" with { type: "json" };
import bridgeSessionResponse from "@/shared/resources/schemas/bridge-session-response.schema.json" with { type: "json" };
import bridgeViewResponse from "@/shared/resources/schemas/bridge-view-response.schema.json" with { type: "json" };
import liveServerMessage from "@/shared/resources/schemas/live-server-message.schema.json" with { type: "json" };
import ollamaTagsResponse from "@/shared/resources/schemas/ollama-tags-response.schema.json" with { type: "json" };
import openaiChatRequest from "@/shared/resources/schemas/openai-chat-request.schema.json" with { type: "json" };
import openaiChatResponse from "@/shared/resources/schemas/openai-chat-response.schema.json" with { type: "json" };
import openaiModelsResponse from "@/shared/resources/schemas/openai-models-response.schema.json" with { type: "json" };
import pageMessage from "@/shared/resources/schemas/page-message.schema.json" with { type: "json" };
import recentChat from "@/shared/resources/schemas/recent-chat.schema.json" with { type: "json" };
import toolCalls from "@/shared/resources/schemas/tool-calls.schema.json" with { type: "json" };
import walkthrough from "@/shared/resources/schemas/walkthrough.schema.json" with { type: "json" };

const SCHEMA_DOCUMENTS = {
  walkthrough,
  "tool-calls": toolCalls,
  "page-message": pageMessage,
  "bridge-pair-request": bridgePairRequest,
  "bridge-report-request": bridgeReportRequest,
  "bridge-pair-response": bridgePairResponse,
  "bridge-session-response": bridgeSessionResponse,
  "bridge-view-response": bridgeViewResponse,
  "recent-chat": recentChat,
  "live-server-message": liveServerMessage,
  "anthropic-message-request": anthropicMessageRequest,
  "anthropic-message-response": anthropicMessageResponse,
  "openai-chat-request": openaiChatRequest,
  "openai-chat-response": openaiChatResponse,
  "openai-models-response": openaiModelsResponse,
  "ollama-tags-response": ollamaTagsResponse
} as const;

export type SchemaName = keyof typeof SCHEMA_DOCUMENTS;
function isSchemaName(name: string): name is SchemaName {
  return Object.hasOwn(SCHEMA_DOCUMENTS, name);
}
export const SCHEMA_NAMES = Object.keys(SCHEMA_DOCUMENTS).filter(isSchemaName);

/** One violation: `pointer` is the JSON Pointer to the offending value (empty for the root). */
export interface SchemaViolation {
  readonly pointer: string;
  readonly message: string;
}

export type SchemaResult =
  | { readonly kind: "valid" }
  | {
      readonly kind: "invalid";
      readonly errors: readonly SchemaViolation[];
    };

const SUMMARY_LIMIT = 5;

const VALID: SchemaResult = { kind: "valid" };

function invalid(...errors: SchemaViolation[]) {
  return {
    kind: "invalid",
    errors
  } satisfies SchemaResult;
}

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);

const compiled = new Map<SchemaName, ValidateFunction>();

function validator(name: SchemaName) {
  const cached = compiled.get(name);
  if (cached !== undefined) {
    return cached;
  }

  const created = ajv.compile(SCHEMA_DOCUMENTS[name]);
  compiled.set(name, created);
  return created;
}

function distinct(errors: readonly SchemaViolation[]) {
  const seen = new Set<string>();
  return errors.filter(error => {
    const key = `${error.pointer}\u0000${error.message}`;
    const isNew = !seen.has(key);
    seen.add(key);
    return isNew;
  });
}

export function validate({ name, value }: { name: SchemaName; value: unknown }) {
  const check = validator(name);
  if (check(value)) {
    return VALID;
  }

  const errors = (check.errors ?? []).map(error => ({
    pointer: error.instancePath,
    message: error.message ?? "is invalid"
  }));
  return invalid(...distinct(errors));
}

export function validateJson({ name, json }: { name: SchemaName; json: string }) {
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return invalid({
        pointer: "",
        message: `not JSON: ${error.message}`
      });
    }

    throw error;
  }
  return validate({
    name,
    value
  });
}

/** `/steps/2/file: must have required property 'file'`. */
export function violationLine(error: SchemaViolation) {
  return `${error.pointer === "" ? "(root)" : error.pointer}: ${error.message}`;
}

/** The array index right under `prefix` (`/steps` gives 2 for `/steps/2/file`); undefined when outside the array. */
export function violationIndexUnder({ error, prefix }: { error: SchemaViolation; prefix: string }) {
  if (!error.pointer.startsWith(`${prefix}/`)) {
    return undefined;
  }

  const index = Number(error.pointer.slice(prefix.length + 1).split("/")[0]);
  return Number.isInteger(index) ? index : undefined;
}

/** All violations as one log line. */
export function violationSummary({
  errors,
  limit = SUMMARY_LIMIT
}: {
  errors: readonly SchemaViolation[];
  limit?: number;
}) {
  const shown = errors.slice(0, limit).map(violationLine).join("; ");
  const more = errors.length - limit;
  return more > 0 ? `${shown}; and ${more} more` : shown;
}

/** The reasons for the violations under item `index` of the array at `prefix`. */
export function reasonsFor({
  errors,
  prefix,
  index
}: {
  errors: readonly SchemaViolation[];
  prefix: string;
  index: number;
}) {
  return errors
    .filter(
      error =>
        violationIndexUnder({
          error,
          prefix
        }) === index
    )
    .map(violationLine);
}
