import { defineExtensionMessaging } from "@webext-core/messaging";

import type { BridgeSession } from "./bridge-channel.ts";
import type { Activation, GlicCommandMap, GlicReportMap } from "./bridge-vocab.ts";
import type { Frame } from "./frame.ts";
import type { ClipEvent } from "./plugin-api.ts";

export const ExtensionMessage = {
  PAIR: "pair",
  GLIC_HELLO: "glicHello",
  GLIC_CAPTURE: "glicCapture",
  GLIC_SESSION: "glicSession",
  GLIC_CLIP: "glicClip"
} as const;

export interface GlicHello extends Activation {
  isMine: boolean;
}

export interface StartResult {
  isStarted: boolean;
  detail: string;
}

interface ExtensionProtocolMap extends GlicCommandMap, GlicReportMap {
  [ExtensionMessage.PAIR](data: { origin: string; code: string }): StartResult;
  [ExtensionMessage.GLIC_HELLO](): GlicHello;
  [ExtensionMessage.GLIC_CAPTURE](): Frame | null;
  [ExtensionMessage.GLIC_SESSION](): BridgeSession | null;
  [ExtensionMessage.GLIC_CLIP](data: { event: ClipEvent }): string | null;
}

/** Between the content scripts and the worker. */
export const extensionMessenger = defineExtensionMessaging<ExtensionProtocolMap>();
