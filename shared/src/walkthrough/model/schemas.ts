// Checks JSON against the zod schema of its name. Each wire shape is written down once, in `contracts/`; this registry
// is the one place their names are listed.
import type { z } from "zod";

import {
  acpConfigSchema,
  acpInstalledSchema,
  acpMessageSchema,
  acpRegistrySchema
} from "@/shared/src/walkthrough/contracts/acp.ts";
import {
  anthropicMessageRequestSchema,
  anthropicMessageResponseSchema,
  ollamaTagsResponseSchema,
  openaiChatRequestSchema,
  openaiChatResponseSchema,
  openaiModelsResponseSchema
} from "@/shared/src/walkthrough/contracts/agent-api.ts";
import { toolCallsSchema, walkthroughBlockSchema } from "@/shared/src/walkthrough/contracts/agent-blocks.ts";
import { pageMessageSchema } from "@/shared/src/walkthrough/contracts/page-message.ts";
import { savedChatSchema } from "@/shared/src/walkthrough/contracts/saved-chat.ts";

const SCHEMAS = {
  walkthrough: walkthroughBlockSchema,
  "tool-calls": toolCallsSchema,
  "page-message": pageMessageSchema,
  "recent-chat": savedChatSchema,
  "anthropic-message-request": anthropicMessageRequestSchema,
  "anthropic-message-response": anthropicMessageResponseSchema,
  "openai-chat-request": openaiChatRequestSchema,
  "openai-chat-response": openaiChatResponseSchema,
  "openai-models-response": openaiModelsResponseSchema,
  "ollama-tags-response": ollamaTagsResponseSchema,
  "acp-config": acpConfigSchema,
  "acp-message": acpMessageSchema,
  "acp-installed": acpInstalledSchema,
  "acp-registry": acpRegistrySchema
} as const satisfies Record<string, z.ZodType>;

export type SchemaName = keyof typeof SCHEMAS;
function isSchemaName(name: string): name is SchemaName {
  return Object.hasOwn(SCHEMAS, name);
}
export const SCHEMA_NAMES = Object.keys(SCHEMAS).filter(isSchemaName);

/** One violation: `pointer` is the JSON Pointer to the offending value (empty for the root). */
export interface SchemaViolation {
  readonly pointer: string;
  readonly message: string;
}

export const SchemaResultKind = {
  VALID: "valid",
  INVALID: "invalid"
} as const;

export type SchemaResult =
  | { readonly kind: typeof SchemaResultKind.VALID }
  | {
      readonly kind: typeof SchemaResultKind.INVALID;
      readonly errors: readonly SchemaViolation[];
    };

const SUMMARY_LIMIT = 5;

const VALID: SchemaResult = { kind: SchemaResultKind.VALID };

function invalid(...errors: SchemaViolation[]) {
  return {
    kind: SchemaResultKind.INVALID,
    errors
  } satisfies SchemaResult;
}

function pointerOf(path: readonly PropertyKey[]) {
  return path.map(key => `/${String(key).replaceAll("~", "~0").replaceAll("/", "~1")}`).join("");
}

export function validate({ name, value }: { name: SchemaName; value: unknown }) {
  const result = SCHEMAS[name].safeParse(value);
  if (result.success) {
    return VALID;
  }

  const errors = result.error.issues.map(issue => ({
    pointer: pointerOf(issue.path),
    message: issue.message
  }));
  return invalid(...errors);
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
