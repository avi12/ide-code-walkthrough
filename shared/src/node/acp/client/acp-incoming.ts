// What the agent sends on its own: requests the client answers (read-only), and updates on a running prompt.
import type { StreamSignal } from "@/shared/src/agent/run/run-transcript.ts";
import { StreamSignalKind } from "@/shared/src/agent/run/run-transcript.ts";
import { AcpMethod } from "@/shared/src/node/acp/wire/acp-message.ts";
import { REQUEST_REJECTED } from "@/shared/src/node/acp/wire/acp-outcome.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";

import { permissionParamsSchema, readFileParamsSchema } from "./acp-client-schemas.ts";
import type { SessionUpdate } from "./acp-client-schemas.ts";
import type { AcpFileReader } from "./acp-files.ts";
import { AcpFileReadKind } from "./acp-files.ts";

const METHOD_NOT_FOUND = -32_601;
const INVALID_PARAMS = -32_602;
const RESOURCE_NOT_FOUND = -32_002;
const MAX_PROGRESS_LENGTH = 120;
const READ_ONLY_TOOL_KINDS: ReadonlySet<string> = new Set(["read", "search"]);

/** The client's answer to a request from the agent. */
export type AcpReply =
  | {
      readonly ok: true;
      readonly result: JsonObject;
    }
  | {
      readonly ok: false;
      readonly code: number;
      readonly message: string;
    };

function granted(result: JsonObject) {
  return {
    ok: true,
    result
  } satisfies AcpReply;
}

function denied({ code, message }: { code: number; message: string }) {
  return {
    ok: false,
    code,
    message
  } satisfies AcpReply;
}

/** Allows only a read or a search when the agent offers an allow-once; otherwise rejects, or cancels. */
function permissionReply(params: JsonObject) {
  const { options, toolCall } = permissionParamsSchema.parse(params);
  const toolKind = toolCall?.kind;
  const isReadOnly = toolKind !== undefined && READ_ONLY_TOOL_KINDS.has(toolKind);
  const wanted = isReadOnly ? ["allow_once", "reject_once", "reject_always"] : ["reject_once", "reject_always"];
  for (const kind of wanted) {
    const optionId = options
      .filter(option => option.kind === kind)
      .map(option => option.optionId)
      .find(id => id !== undefined);
    if (optionId !== undefined) {
      return granted({
        outcome: {
          outcome: "selected",
          optionId
        }
      });
    }
  }

  return granted({
    outcome: {
      outcome: "cancelled"
    }
  });
}

function readFileReply({ params, files }: { params: JsonObject; files: AcpFileReader }) {
  const { path: file, line, limit } = readFileParamsSchema.parse(params);
  if (file === undefined) {
    return denied({
      code: INVALID_PARAMS,
      message: "path is required"
    });
  }

  const read = files({
    path: file,
    line,
    limit
  });
  return read.kind === AcpFileReadKind.TEXT
    ? granted({ content: read.content })
    : denied({
        code: RESOURCE_NOT_FOUND,
        message: read.reason
      });
}

/** The answer to one request from the agent: reads inside the project, nothing that writes. */
export function replyTo({ method, params, files }: { method: string; params: JsonObject; files: AcpFileReader }) {
  switch (method) {
    case AcpMethod.READ_TEXT_FILE:
      return readFileReply({
        params,
        files
      });
    case AcpMethod.WRITE_TEXT_FILE:
      return denied({
        code: REQUEST_REJECTED,
        message: "The walkthrough is read-only"
      });
    case AcpMethod.REQUEST_PERMISSION:
      return permissionReply(params);
    default:
      return denied({
        code: METHOD_NOT_FOUND,
        message: `Method not found: ${method}`
      });
  }
}

function shortened(text: string) {
  const line = text.replaceAll(/\s+/g, " ").trim();
  return line.length > MAX_PROGRESS_LENGTH ? `${line.slice(0, MAX_PROGRESS_LENGTH - 1)}…` : line;
}

function progressOf({ sessionUpdate, title }: SessionUpdate) {
  switch (sessionUpdate) {
    case "tool_call":
      return title === undefined || title.trim() === "" ? "Using a tool" : shortened(title);
    case "agent_thought_chunk":
      return "Thinking";
    case "plan":
      return "Planning";
    default:
      return undefined;
  }
}

/** What a session update adds to the answer being streamed; undefined when it adds nothing. */
export function signalOfUpdate(update: SessionUpdate) {
  if (update.sessionUpdate === "agent_message_chunk") {
    const text = update.content?.type === "text" ? update.content.text : undefined;
    return (
      text === undefined
        ? undefined
        : {
            kind: StreamSignalKind.TEXT_DELTA,
            text
          }
    ) satisfies StreamSignal | undefined;
  }

  const progress = progressOf(update);
  return (
    progress === undefined
      ? undefined
      : {
          kind: StreamSignalKind.PROGRESS,
          text: progress
        }
  ) satisfies StreamSignal | undefined;
}
