import type { SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import type { AccessToken } from "./access.ts";

/** How a `chat` call on the Copilot hub ended. */
export type HubOutcome =
  | {
      readonly kind: "answered";
      readonly text: string;
      readonly conversation: SessionId | undefined;
      /** How many of the day's free messages are left, when the hub says. */
      readonly remainingAllowance: number | undefined;
    }
  /** The day's free messages are used up until `resetAt` (epoch milliseconds; undefined when the hub does not say). */
  | {
      readonly kind: "allowance-spent";
      readonly resetAt: number | undefined;
    }
  /** The hub turned the connection away before the handshake: the token is stale or for the wrong scope. */
  | { readonly kind: "token-refused" }
  | {
      readonly kind: "failed";
      readonly reason: string;
    }
  | { readonly kind: "cancelled" };

/** What one SignalR record from the hub means. */
export type HubFrame =
  /** `{}`: the hub took the handshake, so the call can go. */
  | { readonly kind: "handshake-accepted" }
  | {
      readonly kind: "result";
      readonly outcome: HubOutcome;
    }
  /** The call or the connection ended without a result. */
  | {
      readonly kind: "ended";
      readonly reason: string;
    }
  /** Progress updates, pings and the rest: nothing to act on. */
  | { readonly kind: "other" };

export const HUB_ORIGIN = "https://copilot.com";
export const HUB_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/157.0.0.0 Safari/537.36 Edg/157.0.0.0";
export const RECORD_END = "\u001E";

/** The nested app copilot.com brokers, and the scope its chat hub takes, for the Windows MSAL helper. */
export const COPILOT_CLIENT_ID = "c0ab8ce9-e9a0-42e7-b064-33d422df41f1";
export const COPILOT_SCOPE = "https://substrate.office.com/sydney/v2/.default";

const HUB = "wss://substrate.office.com/m365Copilot/Chathub/";
const TYPE_INVOCATION = 4;
const TYPE_UPDATE = 1;
const TYPE_RESULT = 2;
const TYPE_COMPLETION = 3;
const TYPE_PING = 6;
const TYPE_CLOSE = 7;
const SUCCESS = "Success";
const OUT_OF_CREDITS = "OutOfCredits";

/** The parameters after the token are required: without them the upgrade fails. */
const FIXED_PARAMETERS: readonly (readonly [string, string])[] = [
  ["source", '"officeweb"'],
  ["product", "Office"],
  ["agentHost", "Bizchat.FullScreen"],
  ["licenseType", "Free"],
  ["isEdu", "false"],
  ["agent", "web"],
  ["scenario", "OfficeWebFreeConsumerCopilot"]
];

/** The ids one `chat` call carries; `conversation` names the chat it starts in the account's history. */
export interface CallIds {
  readonly session: string;
  readonly conversation: string;
}

export function newCallIds() {
  return {
    session: crypto.randomUUID().replaceAll("-", ""),
    conversation: crypto.randomUUID()
  } satisfies CallIds;
}

export function chatUrl({
  ids,
  token,
  sessionHeaderId = crypto.randomUUID()
}: {
  ids: CallIds;
  token: AccessToken;
  sessionHeaderId?: string;
}) {
  const parameters: readonly (readonly [string, string])[] = [
    ["chatsessionid", ids.session],
    ["clientrequestid", ids.session],
    ["X-SessionId", sessionHeaderId],
    ["ConversationId", ids.conversation],
    ["access_token", token],
    ...FIXED_PARAMETERS
  ];
  const query = parameters.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join("&");
  return `${HUB}?${query}`;
}

function record(json: unknown) {
  return `${JSON.stringify(json)}${RECORD_END}`;
}

export const HANDSHAKE: string = record({
  protocol: "json",
  version: 1
});
export const PING: string = record({ type: TYPE_PING });

/** The least the hub accepts: no plugins (so no web search), one new conversation. */
export function chatCall({ ids, prompt }: { ids: CallIds; prompt: string }) {
  return record({
    arguments: [
      {
        source: "officeweb",
        clientCorrelationId: ids.session,
        sessionId: ids.session,
        requestId: ids.session,
        traceId: ids.session,
        isStartOfSession: true,
        optionsSets: ["enable_msa_user"],
        streamingMode: "ConciseWithPadding",
        options: {},
        extraExtensionParameters: {},
        allowedMessageTypes: ["Chat", "Progress", "EndOfRequest"],
        sliceIds: [],
        threadLevelGptId: {},
        message: {
          author: "user",
          inputMethod: "Keyboard",
          text: prompt,
          requestId: ids.session,
          locale: "en-us",
          messageType: "Chat",
          experienceType: "Default",
          adaptiveCards: []
        },
        plugins: [],
        tone: "Magic",
        disconnectBehavior: "continue"
      }
    ],
    invocationId: "0",
    target: "chat",
    type: TYPE_INVOCATION
  });
}

interface JsonObject {
  readonly [key: string]: unknown;
}

function asObject(value: unknown) {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : undefined
  ) satisfies JsonObject | undefined;
}

function asList(value: unknown) {
  return (Array.isArray(value) ? (value as readonly unknown[]) : []) satisfies readonly unknown[];
}
function asString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}
function asNumber(value: unknown) {
  return typeof value === "number" ? value : undefined;
}

function parseRecord(text: string) {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return undefined;
  }
}

function isAnswerMessage(message: JsonObject) {
  return message["author"] === "bot" && !("messageType" in message);
}

function epochMilliseconds(text: string) {
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/** The answer is the last bot message with text and no `messageType` (the typed ones are hints and progress). */
export function outcomeOfResult(result: JsonObject) {
  const item = asObject(result["item"]);
  if (item === undefined) {
    return {
      kind: "failed",
      reason: "The hub's result had no item"
    } satisfies HubOutcome;
  }

  const status = asObject(item["result"]);
  const meter = asObject(asList(status?.["meteringInformation"])[0]);
  const value = asString(status?.["value"]);
  const isSpent = value === OUT_OF_CREDITS || meter?.["hasAccess"] === false;
  if (isSpent) {
    const resetAt = asString(meter?.["resetAt"]);
    return {
      kind: "allowance-spent",
      resetAt: resetAt === undefined ? undefined : epochMilliseconds(resetAt)
    } satisfies HubOutcome;
  }

  if (value !== SUCCESS) {
    const detail = [value, asString(status?.["errorCode"]), asString(status?.["message"])]
      .filter(part => part !== undefined)
      .join(": ");
    const reason = detail === "" ? "no reason given" : detail;
    return {
      kind: "failed",
      reason: `Microsoft Copilot refused the message (${reason})`
    } satisfies HubOutcome;
  }

  const answer = asList(item["messages"])
    .map(asObject)
    .filter(message => message !== undefined && isAnswerMessage(message))
    .map(message => asString(message?.["text"])?.trim() ?? "")
    .filter(text => text !== "")
    .at(-1);
  if (answer === undefined) {
    return {
      kind: "failed",
      reason: "Microsoft Copilot answered with no text"
    } satisfies HubOutcome;
  }

  return {
    kind: "answered",
    text: answer,
    conversation: sessionId(asString(item["conversationId"])),
    remainingAllowance: asNumber(meter?.["remainingAllowance"])
  } satisfies HubOutcome;
}

function frameOf(text: string) {
  const json = parseRecord(text);
  if (json === undefined) {
    return { kind: "other" } satisfies HubFrame;
  }

  if (Object.keys(json).length === 0) {
    return { kind: "handshake-accepted" } satisfies HubFrame;
  }

  const error = asString(json["error"]);
  switch (asNumber(json["type"])) {
    case TYPE_RESULT:
      return {
        kind: "result",
        outcome: outcomeOfResult(json)
      } satisfies HubFrame;
    case TYPE_COMPLETION:
      return {
        kind: "ended",
        reason: error ?? "The chat call ended without an answer"
      } satisfies HubFrame;
    case TYPE_CLOSE:
      return {
        kind: "ended",
        reason: error ?? "The hub closed the connection"
      } satisfies HubFrame;
    case TYPE_UPDATE:
    case TYPE_PING:
      return { kind: "other" } satisfies HubFrame;
    default:
      return (
        error === undefined
          ? { kind: "other" }
          : {
              kind: "ended",
              reason: error
            }
      ) satisfies HubFrame;
  }
}

/** One WebSocket text message may hold several records. */
export function hubFrames(message: string) {
  return message
    .split(RECORD_END)
    .filter(part => part.trim() !== "")
    .map(frameOf);
}
