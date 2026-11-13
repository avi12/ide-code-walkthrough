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

export const newCallIds = (): CallIds => ({
  session: crypto.randomUUID().replaceAll("-", ""),
  conversation: crypto.randomUUID()
});

export const chatUrl = (ids: CallIds, token: AccessToken, sessionHeaderId: string = crypto.randomUUID()): string => {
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
};

const record = (json: unknown): string => `${JSON.stringify(json)}${RECORD_END}`;

export const HANDSHAKE: string = record({
  protocol: "json",
  version: 1
});
export const PING: string = record({ type: TYPE_PING });

/** The least the hub accepts: no plugins (so no web search), one new conversation. */
export const chatCall = (ids: CallIds, prompt: string): string =>
  record({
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

interface JsonObject {
  readonly [key: string]: unknown;
}

const asObject = (value: unknown): JsonObject | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as JsonObject) : undefined;

const asList = (value: unknown): readonly unknown[] => (Array.isArray(value) ? (value as readonly unknown[]) : []);
const asString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const asNumber = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);

const parseRecord = (text: string): JsonObject | undefined => {
  try {
    return asObject(JSON.parse(text));
  } catch {
    return undefined;
  }
};

const isAnswerMessage = (message: JsonObject): boolean => message["author"] === "bot" && !("messageType" in message);

const epochMilliseconds = (text: string): number | undefined => {
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? undefined : parsed;
};

/** The answer is the last bot message with text and no `messageType` (the typed ones are hints and progress). */
export const outcomeOfResult = (result: JsonObject): HubOutcome => {
  const item = asObject(result["item"]);
  if (item === undefined) {
    return {
      kind: "failed",
      reason: "The hub's result had no item"
    };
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
    };
  }

  if (value !== SUCCESS) {
    const detail = [value, asString(status?.["errorCode"]), asString(status?.["message"])]
      .filter(part => part !== undefined)
      .join(": ");
    const reason = detail === "" ? "no reason given" : detail;
    return {
      kind: "failed",
      reason: `Microsoft Copilot refused the message (${reason})`
    };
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
    };
  }

  return {
    kind: "answered",
    text: answer,
    conversation: sessionId(asString(item["conversationId"])),
    remainingAllowance: asNumber(meter?.["remainingAllowance"])
  };
};

const frameOf = (text: string): HubFrame => {
  const json = parseRecord(text);
  if (json === undefined) {
    return { kind: "other" };
  }

  if (Object.keys(json).length === 0) {
    return { kind: "handshake-accepted" };
  }

  const error = asString(json["error"]);
  switch (asNumber(json["type"])) {
    case TYPE_RESULT:
      return {
        kind: "result",
        outcome: outcomeOfResult(json)
      };
    case TYPE_COMPLETION:
      return {
        kind: "ended",
        reason: error ?? "The chat call ended without an answer"
      };
    case TYPE_CLOSE:
      return {
        kind: "ended",
        reason: error ?? "The hub closed the connection"
      };
    case TYPE_UPDATE:
    case TYPE_PING:
      return { kind: "other" };
    default:
      return error === undefined
        ? { kind: "other" }
        : {
            kind: "ended",
            reason: error
          };
  }
};

/** One WebSocket text message may hold several records. */
export const hubFrames = (message: string): readonly HubFrame[] =>
  message
    .split(RECORD_END)
    .filter(part => part.trim() !== "")
    .map(frameOf);
