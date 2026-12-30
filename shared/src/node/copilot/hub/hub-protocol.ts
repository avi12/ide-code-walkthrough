import { z } from "zod";

import { translate } from "@/shared/src/i18n/index.ts";
import type { SessionId } from "@/shared/src/model.ts";
import type { NetworkLoss } from "@/shared/src/net/network-failure.ts";
import type { AccessToken } from "@/shared/src/node/copilot/auth/access.ts";
import {
  lenientList,
  lenientObject,
  objectOrUndefined,
  optionalNumberSchema
} from "@/shared/src/node/stream-parsers/json-lines.ts";
import type { JsonObject } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { optionalTextSchema } from "@/shared/src/text.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

export const MICROSOFT_COPILOT_NAME = "Microsoft Copilot";

export const HubOutcomeKind = {
  ANSWERED: "answered",
  ALLOWANCE_SPENT: "allowance-spent",
  TOKEN_REFUSED: "token-refused",
  FAILED: "failed",
  CANCELLED: "cancelled"
} as const;

/** How a `chat` call on the Copilot hub ended. */
export type HubOutcome =
  | {
      readonly kind: typeof HubOutcomeKind.ANSWERED;
      readonly text: string;
      readonly conversation: SessionId | undefined;
      /** How many of the day's free messages are left, when the hub says. */
      readonly remainingAllowance: number | undefined;
    }
  /** The day's free messages are used up until `resetAt` (epoch milliseconds; undefined when the hub does not say). */
  | {
      readonly kind: typeof HubOutcomeKind.ALLOWANCE_SPENT;
      readonly resetAt: number | undefined;
    }
  /** The hub turned the connection away before the handshake: the token is stale or for the wrong scope. */
  | { readonly kind: typeof HubOutcomeKind.TOKEN_REFUSED }
  | {
      readonly kind: typeof HubOutcomeKind.FAILED;
      readonly reason: string;
      /** Set when the connection failed, rather than the hub refusing the message. */
      readonly network?: NetworkLoss | undefined;
    }
  | { readonly kind: typeof HubOutcomeKind.CANCELLED };

/** A `chat` call that failed for a reason other than the connection. */
export function hubFailure(reason: string) {
  return {
    kind: HubOutcomeKind.FAILED,
    reason
  } satisfies HubOutcome;
}

export const HubFrameKind = {
  HANDSHAKE_ACCEPTED: "handshake-accepted",
  RESULT: "result",
  ENDED: "ended",
  OTHER: "other"
} as const;

/** What one SignalR record from the hub means. */
export type HubFrame =
  /** `{}`: the hub took the handshake, so the call can go. */
  | { readonly kind: typeof HubFrameKind.HANDSHAKE_ACCEPTED }
  | {
      readonly kind: typeof HubFrameKind.RESULT;
      readonly outcome: HubOutcome;
    }
  /** The call or the connection ended without a result. */
  | {
      readonly kind: typeof HubFrameKind.ENDED;
      readonly reason: string;
    }
  /** Progress updates, pings and the rest: nothing to act on. */
  | { readonly kind: typeof HubFrameKind.OTHER };

/** The request is the one Edge's Copilot sidebar sends, as PADE does: its free allowance is far larger than copilot.com's. */
export const HUB_ORIGIN = "https://cr.m365copilotapp.svc.cloud.microsoft";
export const HUB_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0";
export const RECORD_END = "\u001E";

/** Sent wrapped in literal quotes in the url, bare in the `chat` call. */
const SOURCE = "edgeweb";

/** The nested app copilot.com brokers, and the scope its chat hub takes. */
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

/** What the upgrade request's address carries, by the names the service spells. */
type HubParameter =
  | "chatsessionid"
  | "clientrequestid"
  | "X-SessionId"
  | "ConversationId"
  | "access_token"
  | "source"
  | "product"
  | "agentHost"
  | "licenseType"
  | "isEdu"
  | "agent"
  | "scenario";

/** The parameters after the token are required: without them the upgrade fails. */
const FIXED_PARAMETERS = {
  source: `"${SOURCE}"`,
  product: "Edge",
  agentHost: "Bizchat.Sidepane",
  licenseType: "Free",
  isEdu: "false",
  agent: "web",
  scenario: "EdgeWebFreeConsumerCopilot"
} as const satisfies Partial<Record<HubParameter, string>>;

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
  const query = new URLSearchParams({
    chatsessionid: ids.session,
    clientrequestid: ids.session,
    "X-SessionId": sessionHeaderId,
    ConversationId: ids.conversation,
    access_token: token,
    ...FIXED_PARAMETERS
  } satisfies Record<HubParameter, string>);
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
        source: SOURCE,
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

const meterSchema = lenientObject({
  hasAccess: z.unknown().optional(),
  resetAt: optionalTextSchema,
  remainingAllowance: optionalNumberSchema
});

const resultSchema = z.object({
  item: lenientObject({
    result: lenientObject({
      value: optionalTextSchema,
      errorCode: optionalTextSchema,
      message: optionalTextSchema,
      meteringInformation: z.array(z.unknown()).catch([])
    }),
    // Loose: whether a message has a `messageType` at all is what tells the answer apart
    messages: lenientList(
      z.looseObject({
        author: z.unknown().optional(),
        text: optionalTextSchema
      })
    ),
    conversationId: optionalTextSchema
  })
});

const frameSchema = z.object({
  type: optionalNumberSchema,
  error: optionalTextSchema
});

function isAnswerMessage(message: JsonObject) {
  return message["author"] === "bot" && !("messageType" in message);
}

function epochMilliseconds(text: string) {
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? undefined : parsed;
}

/** The answer is the last bot message with text and no `messageType` (the typed ones are hints and progress). */
export function outcomeOfResult(result: JsonObject) {
  const { item } = resultSchema.parse(result);
  if (item === undefined) {
    return hubFailure(translate("copilot_no_text"));
  }

  const status = item.result;
  const meter = meterSchema.parse(status?.meteringInformation[0]);
  const value = status?.value;
  const isSpent = value === OUT_OF_CREDITS || meter?.hasAccess === false;
  if (isSpent) {
    const resetAt = meter?.resetAt;
    return {
      kind: HubOutcomeKind.ALLOWANCE_SPENT,
      resetAt: resetAt === undefined ? undefined : epochMilliseconds(resetAt)
    } satisfies HubOutcome;
  }

  if (value !== SUCCESS) {
    const detail = [value, status?.errorCode, status?.message].filter(part => part !== undefined).join(": ");
    return hubFailure(translate("copilot_refused", detail));
  }

  const answer = item.messages
    .filter(isAnswerMessage)
    .map(message => message.text?.trim() ?? "")
    .filter(text => text !== "")
    .at(-1);
  if (answer === undefined) {
    return hubFailure(translate("copilot_no_text"));
  }

  return {
    kind: HubOutcomeKind.ANSWERED,
    text: answer,
    conversation: sessionId(item.conversationId),
    remainingAllowance: meter?.remainingAllowance
  } satisfies HubOutcome;
}

function frameOf(text: string) {
  const json = objectOrUndefined(text);
  if (json === undefined) {
    return { kind: HubFrameKind.OTHER } satisfies HubFrame;
  }

  if (Object.keys(json).length === 0) {
    return { kind: HubFrameKind.HANDSHAKE_ACCEPTED } satisfies HubFrame;
  }

  const { type, error } = frameSchema.parse(json);
  switch (type) {
    case TYPE_RESULT:
      return {
        kind: HubFrameKind.RESULT,
        outcome: outcomeOfResult(json)
      } satisfies HubFrame;
    case TYPE_COMPLETION:
      return {
        kind: HubFrameKind.ENDED,
        reason: error ?? "The chat call ended without an answer"
      } satisfies HubFrame;
    case TYPE_CLOSE:
      return {
        kind: HubFrameKind.ENDED,
        reason: error ?? "The hub closed the connection"
      } satisfies HubFrame;
    case TYPE_UPDATE:
    case TYPE_PING:
      return { kind: HubFrameKind.OTHER } satisfies HubFrame;
    default:
      return (
        error === undefined
          ? { kind: HubFrameKind.OTHER }
          : {
              kind: HubFrameKind.ENDED,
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
