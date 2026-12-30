import { z } from "zod";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
// PADE's IDE bridge wire, version 1 (PADE owns the spec): newline-delimited UTF-8 JSON, one connection per
// submit. The handshake (hello / welcome / versionMismatch) is frozen across versions; a wrong token gets no answer.
import { agentIdOf } from "@/shared/src/node/pade/records/records.ts";
import {
  epochMillis,
  padeEndpointSchema,
  PadeReplyOutcomeKind,
  padeSessionIdSchema,
  PadeToken
} from "@/shared/src/node/pade/types.ts";
import type { PadeBridgeFile, PadeEndpoint, PadeReplyOutcome, PadeSessionId } from "@/shared/src/node/pade/types.ts";
import { optionalNonBlankSchema } from "@/shared/src/node/stream-parsers/json-lines.ts";
import { sessionId } from "@/shared/src/walkthrough/model/brands.ts";

export const PROTOCOL_VERSION = 1;

/** The longest reply text PADE accepts, in UTF-8 bytes. */
export const MAXIMUM_TEXT_BYTES = 64 * 1024;

/** The longest line either side sends (a full-size text JSON-escaped still fits). */
export const MAXIMUM_LINE_BYTES = 512 * 1024;

/** The pipe names PADE's bridge creates on Windows; nothing else is ever connected to. */
const WINDOWS_ENDPOINT = /^\\\\\.\\pipe\\pade-ide-bridge-[\p{L}\p{N}]+$/u;

const GreetingType = {
  WELCOME: "welcome",
  VERSION_MISMATCH: "versionMismatch"
} as const;

const failureReasonSchema = z.enum(["tooLarge", "invalidText", "notDelivered", "unknown"]);

/** Why PADE refused a submit (the `reason` of a `failed` reply), a closed set frozen with protocol version 1. */
export const FAILURE_DESCRIPTIONS = {
  tooLarge: "the reply is too long for PADE",
  invalidText: "PADE refused the reply's text",
  notDelivered: "PADE could not type the reply into the session",
  unknown: "PADE failed"
} as const satisfies Record<z.infer<typeof failureReasonSchema>, string>;

const optionalIntegerSchema = z.int().optional().catch(undefined);

const greetingSchema = z.object({
  type: optionalNonBlankSchema,
  protocolVersion: optionalIntegerSchema
});

const submitReplySchema = z.object({
  requestId: optionalIntegerSchema,
  type: optionalNonBlankSchema,
  reason: failureReasonSchema.catch("unknown")
});

const bridgeFileSchema = z.object({
  protocolVersion: z.literal(PROTOCOL_VERSION),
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
  return `${JSON.stringify(body)}\n`;
}

export function helloLine(token: PadeToken) {
  return line({
    type: "hello",
    protocolVersion: PROTOCOL_VERSION,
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

/** Why PADE's greeting ends the exchange; undefined for a welcome. */
export function greetingProblem(text: string) {
  const greeting = greetingSchema.safeParse(parseJson(text)).data;
  const version = greeting?.protocolVersion;
  const isWelcome = greeting?.type === GreetingType.WELCOME && version === PROTOCOL_VERSION;
  if (isWelcome) {
    return undefined;
  }

  const isMismatch = greeting?.type === GreetingType.VERSION_MISMATCH && version !== undefined;
  return isMismatch
    ? `PADE speaks bridge protocol ${version}, this extension ${PROTOCOL_VERSION}`
    : "PADE sent an unreadable greeting";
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
    case PadeReplyOutcomeKind.SESSION_GONE:
      return { kind: json.type } satisfies PadeReplyOutcome;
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
  return text
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/[^\P{Cc}\n\t]/gu, "")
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

/** Whether `endpoint` is one PADE's bridge creates: one of its pipe names on Windows, a socket path elsewhere. */
export function isBridgeEndpoint({ endpoint, isWindows }: { endpoint: PadeEndpoint; isWindows: boolean }) {
  return isWindows ? WINDOWS_ENDPOINT.test(endpoint) : endpoint.startsWith("/");
}
