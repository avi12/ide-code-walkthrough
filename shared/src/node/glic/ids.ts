import { randomBytes, timingSafeEqual } from "node:crypto";

import type { Brand } from "@/shared/src/brand.ts";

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

const urlSafe = (bytes: number): string => randomBytes(bytes).toString("base64url");

export const newBridgeToken = (): BridgeToken => urlSafe(TOKEN_BYTES) as BridgeToken;
export const newPairingCode = (): PairingCode => urlSafe(CODE_BYTES) as PairingCode;
export const newRunId = (): RunId => urlSafe(RUN_BYTES) as RunId;

export const bridgeToken = (value: string): BridgeToken | undefined =>
  value.trim() === "" ? undefined : (value as BridgeToken);
export const runId = (value: string): RunId | undefined => (value === "" ? undefined : (value as RunId));
export const captionLineId = (value: string): CaptionLineId | undefined =>
  value === "" ? undefined : (value as CaptionLineId);
export const bridgePort = (value: number): BridgePort | undefined =>
  Number.isInteger(value) && value >= 1 && value <= MAX_PORT ? (value as BridgePort) : undefined;
export const pairingCode = (value: string): PairingCode | undefined =>
  value === "" ? undefined : (value as PairingCode);

/** Compares in constant time, so a guess learns nothing from how long the answer took. */
export const isSameSecret = (known: string, given: string): boolean => {
  const knownBytes = Buffer.from(known, "utf8");
  const givenBytes = Buffer.from(given, "utf8");
  return knownBytes.length === givenBytes.length && timingSafeEqual(knownBytes, givenBytes);
};

/** True when an `Authorization` header carries exactly this token. */
export const isAuthorized = (token: BridgeToken, authorization: string | undefined): boolean => {
  if (authorization === undefined || !authorization.startsWith(BEARER)) {
    return false;
  }

  return isSameSecret(token, authorization.slice(BEARER.length));
};

export const codeMatches = (code: PairingCode, given: string): boolean => isSameSecret(code, given);
