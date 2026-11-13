// Reads the server messages as the reference client's parseServerMessage does.
import { validateJson } from "@/shared/src/walkthrough/schemas.ts";

import { resumeHandle, toolCallId } from "./live-types.ts";
import type { ResumeHandle, ToolCallId } from "./live-types.ts";

/** One function call out of a server toolCall; `args` is the JSON object Gemini filled in. */
export interface FunctionCall {
  readonly id: ToolCallId;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

/** What one server message means, in the order the reference client reports it. */
export type ServerEvent =
  | { readonly kind: "setupComplete" }
  /** Base64 of 16-bit little-endian PCM at 24 kHz, left encoded because it goes on to the speakers as it is. */
  | {
      readonly kind: "audio";
      readonly pcmBase64: string;
    }
  | { readonly kind: "interrupted" }
  | {
      readonly kind: "userText";
      readonly text: string;
    }
  | {
      readonly kind: "modelText";
      readonly text: string;
    }
  | { readonly kind: "turnComplete" }
  | {
      readonly kind: "toolCall";
      readonly calls: readonly FunctionCall[];
    }
  | {
      readonly kind: "toolCallCancellation";
      readonly ids: readonly ToolCallId[];
    }
  | {
      readonly kind: "resumable";
      readonly handle: ResumeHandle;
    }
  | { readonly kind: "goAway" };

type Fields = Readonly<Record<string, unknown>>;

// The schema has already checked each value's type, so these only tell absent (or null) from present.
function objectOf(value: unknown) {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : undefined
  ) satisfies Fields | undefined;
}

function listOf(value: unknown) {
  return (Array.isArray(value) ? value : []) satisfies readonly unknown[];
}

function textOf(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function transcriptionOf({ content, name }: { content: Fields; name: string }) {
  const text = textOf(objectOf(content[name])?.["text"]);
  return text === undefined || text === "" ? undefined : text;
}

function contentEvents(content: Fields) {
  const events: ServerEvent[] = [];
  if (content["interrupted"] === true) {
    events.push({ kind: "interrupted" });
  }

  for (const part of listOf(objectOf(content["modelTurn"])?.["parts"])) {
    const data = textOf(objectOf(objectOf(part)?.["inlineData"])?.["data"]);
    if (data !== undefined) {
      events.push({
        kind: "audio",
        pcmBase64: data
      });
    }
  }
  const heard = transcriptionOf({
    content,
    name: "inputTranscription"
  });
  if (heard !== undefined) {
    events.push({
      kind: "userText",
      text: heard
    });
  }

  const said = transcriptionOf({
    content,
    name: "outputTranscription"
  });
  if (said !== undefined) {
    events.push({
      kind: "modelText",
      text: said
    });
  }

  if (content["turnComplete"] === true) {
    events.push({ kind: "turnComplete" });
  }

  return events;
}

function functionCallsOf(toolCall: Fields) {
  return listOf(toolCall["functionCalls"]).flatMap(call => {
    const fields = objectOf(call);
    const name = textOf(fields?.["name"]);
    return fields === undefined || name === undefined
      ? []
      : [
          {
            id: toolCallId(textOf(fields["id"]) ?? ""),
            name,
            args: objectOf(fields["args"]) ?? {}
          }
        ];
  });
}

function eventsOf(message: Fields) {
  const events: ServerEvent[] = [];
  if (objectOf(message["setupComplete"]) !== undefined) {
    events.push({ kind: "setupComplete" });
  }

  const content = objectOf(message["serverContent"]);
  if (content !== undefined) {
    events.push(...contentEvents(content));
  }

  const toolCall = objectOf(message["toolCall"]);
  if (toolCall !== undefined) {
    events.push({
      kind: "toolCall",
      calls: functionCallsOf(toolCall)
    });
  }

  const cancellation = objectOf(message["toolCallCancellation"]);
  if (cancellation !== undefined) {
    events.push({
      kind: "toolCallCancellation",
      ids: listOf(cancellation["ids"]).flatMap(id => (typeof id === "string" ? [toolCallId(id)] : []))
    });
  }

  const update = objectOf(message["sessionResumptionUpdate"]);
  const handle = textOf(update?.["newHandle"]);
  if (update?.["resumable"] === true && handle !== undefined && handle !== "") {
    events.push({
      kind: "resumable",
      handle: resumeHandle(handle)
    });
  }

  if (objectOf(message["goAway"]) !== undefined) {
    events.push({ kind: "goAway" });
  }

  return events;
}

/** The events in one server message; empty for anything that is not JSON or does not match the schema. */
export function parseServerMessage(text: string) {
  if (
    validateJson({
      name: "live-server-message",
      json: text
    }).kind === "invalid"
  ) {
    return [] satisfies readonly ServerEvent[];
  }

  const message = objectOf(JSON.parse(text));
  return (message === undefined ? [] : eventsOf(message)) satisfies readonly ServerEvent[];
}
