// One line of the stdio protocol (`visualstudio/PROTOCOL.md`, Transport): a request, a response or a notification
import { brand } from "@ide-code-walkthrough/shared";
import type { Brand } from "@ide-code-walkthrough/shared";

import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

/** A request's id: a positive integer, counted per sender. */
export type RequestId = Brand<number, "RequestId">;

export type IncomingLine =
  | {
      readonly kind: "request";
      readonly id: RequestId;
      readonly method: string;
      readonly params: JsonObject;
    }
  | {
      readonly kind: "notification";
      readonly method: string;
      readonly params: JsonObject;
    }
  | {
      readonly kind: "result";
      readonly id: RequestId;
      readonly result: unknown;
    }
  | {
      readonly kind: "error";
      readonly id: RequestId;
      readonly error: string;
    };

export const LINE_END = "\n";

export function requestId(value: unknown) {
  const isPositiveInteger = typeof value === "number" && Number.isSafeInteger(value) && value > 0;
  return isPositiveInteger ? brand<RequestId>(value) : undefined;
}

function parsedJson(line: string) {
  try {
    const value: unknown = JSON.parse(line);
    return value;
  } catch {
    return undefined;
  }
}

function paramsOf(fields: JsonObject) {
  const { params } = fields;
  if (params === undefined) {
    return {} satisfies JsonObject;
  }

  return isRecord(params) ? params : undefined;
}

/** Reads one line; undefined for anything that is not a well-formed message. */
export function parseLine(line: string) {
  const fields = parsedJson(line);
  if (!isRecord(fields)) {
    return undefined;
  }

  const id = requestId(fields.id);
  const { method } = fields;
  if (typeof method === "string") {
    const params = paramsOf(fields);
    if (params === undefined) {
      return undefined;
    }

    if (fields.id === undefined) {
      return {
        kind: "notification",
        method,
        params
      } satisfies IncomingLine;
    }

    return id === undefined
      ? undefined
      : ({
          kind: "request",
          id,
          method,
          params
        } satisfies IncomingLine);
  }

  if (id === undefined) {
    return undefined;
  }

  if (typeof fields.error === "string") {
    return {
      kind: "error",
      id,
      error: fields.error
    } satisfies IncomingLine;
  }

  return "result" in fields
    ? ({
        kind: "result",
        id,
        result: fields.result
      } satisfies IncomingLine)
    : undefined;
}

export function requestLine({ id, method, params }: { id: RequestId; method: string; params: unknown }) {
  return (
    JSON.stringify({
      id,
      method,
      params
    }) + LINE_END
  );
}

export function notificationLine({ method, params }: { method: string; params: unknown }) {
  return (
    JSON.stringify({
      method,
      params
    }) + LINE_END
  );
}

export function resultLine({ id, result }: { id: RequestId; result: unknown }) {
  return (
    JSON.stringify({
      id,
      result: result ?? null
    }) + LINE_END
  );
}

export function errorLine({ id, error }: { id: RequestId; error: string }) {
  return (
    JSON.stringify({
      id,
      error
    }) + LINE_END
  );
}
