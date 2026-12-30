import type { LineSpan } from "@ide-code-walkthrough/shared/editor";

// The methods of `visualstudio/PROTOCOL.md` and the checks on what the extension sends
import type { JsonObject } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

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

/** Host to extension requests. */
export const OUTGOING_REQUESTS = {
  OFFER: "offer",
  SECRETS_GET: "secrets/get",
  SECRETS_STORE: "secrets/store",
  SECRETS_DELETE: "secrets/delete"
} as const;

export type NotifyLevel = "info" | "warn";

export interface EditorShow {
  readonly file: string;
  readonly step: LineSpan | null;
  readonly focus: LineSpan | null;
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
