import { sessionId } from "@/shared/src/walkthrough/brands.ts";

// The IDE bridge wire, version 1 (docs/HANDOFF-pade-ide-bridge.md): newline-delimited UTF-8 JSON, one connection per
// submit. The handshake (hello / welcome / versionMismatch) is frozen across versions; a wrong token gets no answer.
import { agentIdOf, asObject, integerField, parseObject, stringField } from "./records.ts";
import { epochMillis, padeEndpoint, padeSessionId, PadeToken } from "./types.ts";
import type { PadeBridgeFile, PadeEndpoint, PadeReplyOutcome, PadeSessionId } from "./types.ts";

export const PROTOCOL_VERSION = 1;
export const PROTOCOL_VERSION_FIELD = "protocolVersion";

/** The longest reply text PADE accepts, in UTF-8 bytes. */
export const MAXIMUM_TEXT_BYTES = 64 * 1024;

/** The longest line either side sends (a full-size text JSON-escaped still fits). */
export const MAXIMUM_LINE_BYTES = 512 * 1024;

/** The pipe-name prefix PADE's bridge endpoints carry on Windows; nothing else is ever connected to. */
export const WINDOWS_ENDPOINT_PREFIX = String.raw`\\.\pipe\pade-ide-bridge-`;

const UNIX_ROOT = "/";
const LINE_FEED = "\n";
const TAB = "\t";
const CARRIAGE_RETURN_LINE_FEED = "\r\n";
const CARRIAGE_RETURN = "\r";
const LAST_C0_CONTROL = 0x1f;
const DELETE_CODE = 0x7f;
const LAST_C1_CONTROL = 0x9f;

function isIsoControl(character: string) {
  const code = character.charCodeAt(0);
  return code <= LAST_C0_CONTROL || (code >= DELETE_CODE && code <= LAST_C1_CONTROL);
}
const PIPE_SUFFIX = /^[\p{L}\p{N}]+$/u;

export type PadeGreeting =
  | { readonly kind: "welcome" }
  | {
      readonly kind: "versionMismatch";
      readonly protocolVersion: number;
    }
  | { readonly kind: "unreadable" };

/** Why PADE refused a submit (the `reason` of a `failed` reply), a closed set frozen with protocol version 1. */
export const FAILURE_DESCRIPTIONS = {
  tooLarge: "the reply is too long for PADE",
  invalidText: "PADE refused the reply's text",
  notDelivered: "PADE could not type the reply into the session",
  unknown: "PADE failed"
} as const;
export type PadeFailureReason = keyof typeof FAILURE_DESCRIPTIONS;

function isFailureReason(name: string): name is PadeFailureReason {
  return Object.hasOwn(FAILURE_DESCRIPTIONS, name);
}

function failureReasonOf(name: string | undefined) {
  return (name !== undefined && isFailureReason(name) ? name : "unknown") satisfies PadeFailureReason;
}

function line(body: Readonly<Record<string, string | number>>) {
  return `${JSON.stringify(body)}${LINE_FEED}`;
}

export function helloLine(token: PadeToken) {
  return line({
    type: "hello",
    [PROTOCOL_VERSION_FIELD]: PROTOCOL_VERSION,
    token: token.reveal()
  });
}

export function submitLine({ requestId, session, text }: { requestId: number; session: PadeSessionId; text: string }) {
  return line({
    type: "submit",
    requestId,
    sessionId: session,
    text
  });
}

export function parseGreeting(text: string) {
  const json = parseObject(text);
  if (json === undefined) {
    return { kind: "unreadable" } satisfies PadeGreeting;
  }

  const version = integerField({
    json,
    key: PROTOCOL_VERSION_FIELD
  });
  switch (
    stringField({
      json,
      key: "type"
    })
  ) {
    case "welcome":
      return (version === PROTOCOL_VERSION ? { kind: "welcome" } : { kind: "unreadable" }) satisfies PadeGreeting;
    case "versionMismatch":
      return (
        version === undefined
          ? { kind: "unreadable" }
          : {
              kind: "versionMismatch",
              protocolVersion: version
            }
      ) satisfies PadeGreeting;
    default:
      return { kind: "unreadable" } satisfies PadeGreeting;
  }
}

function failed(message: string) {
  return {
    kind: "failed",
    message
  } satisfies PadeReplyOutcome;
}

/** PADE's answer to the submit `requestId`; a line for another request or of another shape is a protocol failure. */
export function parseSubmitReply({ text, requestId }: { text: string; requestId: number }) {
  const json = parseObject(text);
  if (json === undefined) {
    return failed("PADE sent an unreadable reply");
  }

  if (
    integerField({
      json,
      key: "requestId"
    }) !== requestId
  ) {
    return failed("PADE answered another request");
  }

  switch (
    stringField({
      json,
      key: "type"
    })
  ) {
    case "delivered":
      return { kind: "delivered" } satisfies PadeReplyOutcome;
    case "sessionGone":
      return { kind: "sessionGone" } satisfies PadeReplyOutcome;
    case "failed":
      return failed(
        FAILURE_DESCRIPTIONS[
          failureReasonOf(
            stringField({
              json,
              key: "reason"
            })
          )
        ]
      );
    default:
      return failed("PADE sent an unknown reply");
  }
}

/**
 * The text as PADE accepts it: line endings as `\n`, and no control character but newline and tab, so a reply can
 * never end PADE's bracketed paste early or type a key sequence into the agent.
 */
export function sanitize(text: string) {
  return [...text.replaceAll(CARRIAGE_RETURN_LINE_FEED, LINE_FEED).replaceAll(CARRIAGE_RETURN, LINE_FEED)]
    .filter(character => character === LINE_FEED || character === TAB || !isIsoControl(character))
    .join("")
    .trim();
}

export function isWithinSizeLimit(text: string) {
  return Buffer.byteLength(text, "utf8") <= MAXIMUM_TEXT_BYTES;
}

/** The file, or undefined when it is unreadable, of another protocol version, or missing a required field. */
export function parseBridgeFile(text: string) {
  const json = parseObject(text);
  const isWrongVersion =
    json === undefined ||
    integerField({
      json,
      key: PROTOCOL_VERSION_FIELD
    }) !== PROTOCOL_VERSION;
  if (isWrongVersion) {
    return undefined;
  }

  const sessionFields = asObject(json["session"]);
  const projectRoot = stringField({
    json,
    key: "projectRoot"
  });
  const endpoint = stringField({
    json,
    key: "endpoint"
  });
  const token = stringField({
    json,
    key: "token"
  });
  const processId = integerField({
    json,
    key: "processId"
  });
  const id =
    sessionFields === undefined
      ? undefined
      : stringField({
          json: sessionFields,
          key: "id"
        });
  if (
    sessionFields === undefined ||
    projectRoot === undefined ||
    endpoint === undefined ||
    token === undefined ||
    processId === undefined ||
    id === undefined
  ) {
    return undefined;
  }

  return {
    projectRoot,
    endpoint: padeEndpoint(endpoint),
    token: new PadeToken(token),
    processId,
    session: padeSessionId(id),
    agent: agentIdOf(
      stringField({
        json: sessionFields,
        key: "agent"
      })
    ),
    conversationId: sessionId(
      stringField({
        json: sessionFields,
        key: "conversationId"
      })
    ),
    updatedAt: epochMillis(
      integerField({
        json,
        key: "updatedAt"
      }) ?? 0
    )
  } satisfies PadeBridgeFile | undefined;
}

/** Whether `endpoint` is one PADE's bridge creates: its own pipe-name prefix on Windows, a socket path elsewhere. */
export function isBridgeEndpoint({ endpoint, isWindows }: { endpoint: PadeEndpoint; isWindows: boolean }) {
  if (!isWindows) {
    return endpoint.startsWith(UNIX_ROOT);
  }

  const hasPrefix = endpoint.startsWith(WINDOWS_ENDPOINT_PREFIX);
  return hasPrefix && PIPE_SUFFIX.test(endpoint.slice(WINDOWS_ENDPOINT_PREFIX.length));
}
