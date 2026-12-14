import type { LineSpan } from "@ide-code-walkthrough/shared/editor";

// The methods of `visualstudio/PROTOCOL.md` and the checks on what the extension sends
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

export const PAGES = ["chat", "step"] as const;
export type Page = (typeof PAGES)[number];

export const COMMAND_NAMES = [
  "next",
  "previous",
  "cancel",
  "reset",
  "narrate",
  "showStep",
  "toggleEditor",
  "refreshAgents",
  "clearRecents"
] as const;
export type CommandName = (typeof COMMAND_NAMES)[number];

/** Extension to host notifications. */
export const INCOMING_NOTIFICATIONS = {
  START: "start",
  ROOT_CHANGED: "root/changed",
  PAGE_READY: "page/ready",
  PAGE_MESSAGE: "page/message",
  ASK: "ask",
  COMMAND: "command",
  SHUTDOWN: "shutdown"
} as const;
export type IncomingNotification = (typeof INCOMING_NOTIFICATIONS)[keyof typeof INCOMING_NOTIFICATIONS];

/** Extension to host requests. */
export const INCOMING_REQUESTS = {
  API_PROVIDERS: "apiProviders",
  API_KEY_SET: "apiKey/set",
  API_KEY_CLEAR: "apiKey/clear",
  VOICES: "voices",
  VOICE_CHOOSE: "voice/choose",
  REPLY_TO_STEP: "replyToStep"
} as const;
export type IncomingRequest = (typeof INCOMING_REQUESTS)[keyof typeof INCOMING_REQUESTS];

/** Host to extension notifications. */
export const OUTGOING_NOTIFICATIONS = {
  PAGE_POST: "page/post",
  WINDOW_SHOW: "window/show",
  EDITOR_SHOW: "editor/show",
  EDITOR_CLEAR: "editor/clear",
  CONTEXT: "context",
  NOTIFY: "notify",
  OPEN_EXTERNAL: "openExternal"
} as const;
export type OutgoingNotification = (typeof OUTGOING_NOTIFICATIONS)[keyof typeof OUTGOING_NOTIFICATIONS];

/** Host to extension requests. */
export const OUTGOING_REQUESTS = {
  SECRETS_GET: "secrets/get",
  SECRETS_STORE: "secrets/store",
  SECRETS_DELETE: "secrets/delete"
} as const;
export type OutgoingRequest = (typeof OUTGOING_REQUESTS)[keyof typeof OUTGOING_REQUESTS];

export type Reveal = "top" | "center";
export type NotifyLevel = "info" | "warn";

export interface EditorShow {
  readonly file: string;
  readonly step: LineSpan | null;
  readonly focus: LineSpan | null;
  readonly reveal: Reveal;
}

export interface Selection {
  readonly file: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly isEndAtLineStart: boolean;
}

function isOneOf<Value extends string>({ values, value }: { values: readonly Value[]; value: unknown }) {
  return values.find(candidate => candidate === value);
}

export function isIncomingNotification(method: string): method is IncomingNotification {
  return Object.values(INCOMING_NOTIFICATIONS).some(known => known === method);
}

export function isIncomingRequest(method: string): method is IncomingRequest {
  return Object.values(INCOMING_REQUESTS).some(known => known === method);
}

export function textParam({ params, name }: { params: JsonObject; name: string }) {
  const value = params[name];
  return typeof value === "string" ? value : undefined;
}

function lineParam({ params, name }: { params: JsonObject; name: string }) {
  const value = params[name];
  const isLine = typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
  return isLine ? value : undefined;
}

/** `root` as the host keeps it: absolute with forward slashes, null when nothing is open; undefined when malformed. */
export function rootParam(params: JsonObject) {
  const { root } = params;
  if (root === null) {
    return null;
  }

  return typeof root === "string" && root.trim() !== ""
    ? root.replaceAll("\\", "/").replace(/(?<!:)\/+$/, "")
    : undefined;
}

export function pageParam(params: JsonObject) {
  return isOneOf({
    values: PAGES,
    value: params.page
  });
}

export function commandParam(params: JsonObject) {
  return isOneOf({
    values: COMMAND_NAMES,
    value: params.name
  });
}

/** The `ask` selection: null when nothing is selected, undefined when malformed. */
export function selectionParam(params: JsonObject) {
  const { selection } = params;
  if (selection === null) {
    return null;
  }

  if (!isRecord(selection)) {
    return undefined;
  }

  const file = textParam({
    params: selection,
    name: "file"
  });
  const startLine = lineParam({
    params: selection,
    name: "startLine"
  });
  const endLine = lineParam({
    params: selection,
    name: "endLine"
  });
  const { isEndAtLineStart } = selection;
  const isWellFormed =
    file !== undefined &&
    startLine !== undefined &&
    endLine !== undefined &&
    endLine >= startLine &&
    typeof isEndAtLineStart === "boolean";
  return isWellFormed
    ? ({
        file: file.replaceAll("\\", "/"),
        startLine,
        endLine,
        isEndAtLineStart
      } satisfies Selection)
    : undefined;
}
