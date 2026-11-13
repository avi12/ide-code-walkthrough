import { randomBytes, timingSafeEqual } from "node:crypto";

import { type Brand, brand } from "@/shared/src/brand.ts";

/** The per-run secret the extension sends with every call. It lives in memory only. */
export type BridgeToken = Brand<string, "BridgeToken">;
/** The one-time code in the pairing page's address; traded once for the {@link BridgeToken}. */
export type PairingCode = Brand<string, "PairingCode">;
/** One start of a voice session; a stale Gemini window learns from it that it is not wanted. */
export type RunId = Brand<string, "RunId">;
/** One caption line in Gemini's page, as the extension numbered it. */
export type CaptionLineId = Brand<string, "CaptionLineId">;
/** A TCP port the bridge listens on. */
export type BridgePort = Brand<number, "BridgePort">;

const TOKEN_BYTES = 32;
const CODE_BYTES = 24;
const RUN_BYTES = 12;
const MAX_PORT = 65_535;
const BEARER = "Bearer ";

function urlSafe(bytes: number) {
  return randomBytes(bytes).toString("base64url");
}

export function newBridgeToken() {
  return brand<BridgeToken>(urlSafe(TOKEN_BYTES));
}
export function newPairingCode() {
  return brand<PairingCode>(urlSafe(CODE_BYTES));
}
export function newRunId() {
  return brand<RunId>(urlSafe(RUN_BYTES));
}

export function bridgeToken(value: string) {
  return (value.trim() === "" ? undefined : brand<BridgeToken>(value)) satisfies BridgeToken | undefined;
}
export function runId(value: string) {
  return (value === "" ? undefined : brand<RunId>(value)) satisfies RunId | undefined;
}
export function captionLineId(value: string) {
  return (value === "" ? undefined : brand<CaptionLineId>(value)) satisfies CaptionLineId | undefined;
}
export function bridgePort(value: number) {
  const isPort = Number.isInteger(value) && value >= 1 && value <= MAX_PORT;
  return (isPort ? brand<BridgePort>(value) : undefined) satisfies BridgePort | undefined;
}
export function pairingCode(value: string) {
  return (value === "" ? undefined : brand<PairingCode>(value)) satisfies PairingCode | undefined;
}

/** Compares in constant time, so a guess learns nothing from how long the answer took. */
export function isSameSecret({ known, given }: { known: string; given: string }) {
  const knownBytes = Buffer.from(known, "utf8");
  const givenBytes = Buffer.from(given, "utf8");
  return knownBytes.length === givenBytes.length && timingSafeEqual(knownBytes, givenBytes);
}

/** True when an `Authorization` header carries exactly this token. */
export function isAuthorized({ token, authorization }: { token: BridgeToken; authorization: string | undefined }) {
  const hasNoBearer = authorization === undefined || !authorization.startsWith(BEARER);
  if (hasNoBearer) {
    return false;
  }

  return isSameSecret({
    known: token,
    given: authorization.slice(BEARER.length)
  });
}

export function codeMatches({ code, given }: { code: PairingCode; given: string }) {
  return isSameSecret({
    known: code,
    given
  });
}
