import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
// PADE's IDE bridge wire, version 1 (PADE owns the spec): newline-delimited UTF-8 JSON, one connection per
// submit. The handshake (hello / welcome / versionMismatch) is frozen across versions; a wrong token gets no answer.
import { agentIdOf } from "@/shared/src/node/pade/records/records.ts";
import { epochMillis, padeEndpointSchema, padeSessionIdSchema, PadeToken } from "@/shared/src/node/pade/types.ts";
import type { PadeBridgeFile, PadeEndpoint, PadeReplyOutcome, PadeSessionId } from "@/shared/src/node/pade/types.ts";
import { PadeReplyOutcomeKind } from "@/shared/src/node/pade/types.ts";
import { optionalNonBlankSchema } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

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

export const PadeGreetingKind = {
  WELCOME: "welcome",
  VERSION_MISMATCH: "versionMismatch",
  UNREADABLE: "unreadable"
} as const;

export type PadeGreeting =
  | { readonly kind: typeof PadeGreetingKind.WELCOME }
  | {
      readonly kind: typeof PadeGreetingKind.VERSION_MISMATCH;
      readonly protocolVersion: number;
    }
  | { readonly kind: typeof PadeGreetingKind.UNREADABLE };

const failureReasonSchema = z.enum(["tooLarge", "invalidText", "notDelivered", "unknown"]);
export type PadeFailureReason = z.infer<typeof failureReasonSchema>;

/** Why PADE refused a submit (the `reason` of a `failed` reply), a closed set frozen with protocol version 1. */
export const FAILURE_DESCRIPTIONS = {
  tooLarge: "the reply is too long for PADE",
  invalidText: "PADE refused the reply's text",
  notDelivered: "PADE could not type the reply into the session",
  unknown: "PADE failed"
} as const satisfies Record<PadeFailureReason, string>;

const optionalIntegerSchema = z.int().optional().catch(undefined);

const greetingSchema = z.object({
  type: optionalNonBlankSchema,
  [PROTOCOL_VERSION_FIELD]: optionalIntegerSchema
});

const submitReplySchema = z.object({
  requestId: optionalIntegerSchema,
  type: optionalNonBlankSchema,
  reason: failureReasonSchema.catch("unknown")
});

const bridgeFileSchema = z.object({
  [PROTOCOL_VERSION_FIELD]: z.literal(PROTOCOL_VERSION),
  projectRoot: z.string().refine(value => value.trim() !== ""),
  endpoint: padeEndpointSchema,
  token: z.string().refine(value => value.trim() !== ""),
  processId: z.int(),
  session: z.object({
    id: padeSessionIdSchema,
    agent: optionalNonBlankSchema,
    conversationId: optionalNonBlankSchema
  }),
  updatedAt: optionalIntegerSchema
});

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
  const json = greetingSchema.safeParse(parseJson(text)).data;
  if (json === undefined) {
    return { kind: PadeGreetingKind.UNREADABLE } satisfies PadeGreeting;
  }

  const version = json[PROTOCOL_VERSION_FIELD];
  switch (json.type) {
    case PadeGreetingKind.WELCOME:
      return (
        version === PROTOCOL_VERSION ? { kind: PadeGreetingKind.WELCOME } : { kind: PadeGreetingKind.UNREADABLE }
      ) satisfies PadeGreeting;
    case PadeGreetingKind.VERSION_MISMATCH:
      return (
        version === undefined
          ? { kind: PadeGreetingKind.UNREADABLE }
          : {
              kind: PadeGreetingKind.VERSION_MISMATCH,
              protocolVersion: version
            }
      ) satisfies PadeGreeting;
    default:
      return { kind: PadeGreetingKind.UNREADABLE } satisfies PadeGreeting;
  }
}

/** A reply that did not reach PADE, and why. */
export function failed(message: string) {
  return {
    kind: PadeReplyOutcomeKind.FAILED,
    message
  } satisfies PadeReplyOutcome;
}

/** PADE's answer to the submit `requestId`; a line for another request or of another shape is a protocol failure. */
export function parseSubmitReply({ text, requestId }: { text: string; requestId: number }) {
  const json = submitReplySchema.safeParse(parseJson(text)).data;
  if (json === undefined) {
    return failed("PADE sent an unreadable reply");
  }

  if (json.requestId !== requestId) {
    return failed("PADE answered another request");
  }

  switch (json.type) {
    case PadeReplyOutcomeKind.DELIVERED:
      return { kind: PadeReplyOutcomeKind.DELIVERED } satisfies PadeReplyOutcome;
    case PadeReplyOutcomeKind.SESSION_GONE:
      return { kind: PadeReplyOutcomeKind.SESSION_GONE } satisfies PadeReplyOutcome;
    case PadeReplyOutcomeKind.FAILED:
      return failed(FAILURE_DESCRIPTIONS[json.reason]);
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
  const json = bridgeFileSchema.safeParse(parseJson(text)).data;
  if (json === undefined) {
    return undefined;
  }

  const { projectRoot, endpoint, token, processId, session, updatedAt } = json;
  return {
    projectRoot,
    endpoint,
    token: new PadeToken(token),
    processId,
    session: session.id,
    agent: agentIdOf(session.agent),
    conversationId: sessionId(session.conversationId),
    updatedAt: epochMillis(updatedAt ?? 0)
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
