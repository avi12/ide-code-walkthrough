import { z } from "zod";

import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { objectOrUndefined } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";
import { acpRequestSchema, acpResponseSchema } from "@/shared/src/walkthrough/contracts/acp.ts";
import { validate } from "@/shared/src/walkthrough/model/schemas.ts";
import { SchemaResultKind } from "@/shared/src/walkthrough/model/schemas.ts";
import { jsonObjectSchema } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** The `id` of a JSON-RPC message: the agent may use either kind for its own requests. */
export type RpcId = z.infer<typeof acpRequestSchema.shape.id>;

export type RpcOutcome =
  | {
      readonly ok: true;
      readonly result: JsonObject;
    }
  | {
      readonly ok: false;
      readonly code: number;
      readonly message: string;
    };

/** The JSON-RPC methods of the Agent Client Protocol that either side calls. */
export const AcpMethod = {
  INITIALIZE: "initialize",
  SESSION_NEW: "session/new",
  SESSION_LOAD: "session/load",
  SESSION_PROMPT: "session/prompt",
  SESSION_CANCEL: "session/cancel",
  SESSION_UPDATE: "session/update",
  SESSION_SET_MODEL: "session/set_model",
  SESSION_SET_CONFIG_OPTION: "session/set_config_option",
  READ_TEXT_FILE: "fs/read_text_file",
  WRITE_TEXT_FILE: "fs/write_text_file",
  REQUEST_PERMISSION: "session/request_permission"
} as const;
export type AcpMethod = (typeof AcpMethod)[keyof typeof AcpMethod];

export const AcpMessageKind = {
  RESPONSE: "response",
  NOTIFICATION: "notification",
  REQUEST: "request"
} as const;

/** One line an agent wrote to stdout, after it passed `acp-message.schema.json`. */
export type AcpMessage =
  | {
      readonly kind: typeof AcpMessageKind.RESPONSE;
      readonly id: RpcId;
      readonly outcome: RpcOutcome;
    }
  | {
      readonly kind: typeof AcpMessageKind.NOTIFICATION;
      readonly method: string;
      readonly params: JsonObject;
    }
  | {
      readonly kind: typeof AcpMessageKind.REQUEST;
      readonly id: RpcId;
      readonly method: string;
      readonly params: JsonObject;
    };

/** The members of a message that are read, once it has passed the schema. */
const envelopeSchema = z.object({
  id: acpRequestSchema.shape.id.optional().catch(undefined),
  method: optionalTextSchema,
  params: jsonObjectSchema.catch({}),
  result: jsonObjectSchema.catch({}),
  error: acpResponseSchema.shape.error.catch(undefined)
});

/** Never throws: a line that is not JSON, or not an ACP message, reads as undefined. */
export function parseAcpMessage(line: string) {
  const json = objectOrUndefined(line);
  if (
    json === undefined ||
    validate({
      name: "acp-message",
      value: json
    }).kind !== SchemaResultKind.VALID
  ) {
    return undefined;
  }

  const { id, method, params, result, error } = envelopeSchema.parse(json);
  if (method !== undefined) {
    return (
      id === undefined
        ? {
            kind: AcpMessageKind.NOTIFICATION,
            method,
            params
          }
        : {
            kind: AcpMessageKind.REQUEST,
            id,
            method,
            params
          }
    ) satisfies AcpMessage;
  }

  if (id === undefined) {
    return undefined;
  }

  const outcome: RpcOutcome =
    error === undefined
      ? {
          ok: true,
          result
        }
      : {
          ok: false,
          code: error.code,
          message: error.message
        };
  return {
    kind: AcpMessageKind.RESPONSE,
    id,
    outcome
  } satisfies AcpMessage;
}
