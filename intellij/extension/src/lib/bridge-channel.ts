import { defineCustomEventMessaging } from "@webext-core/messaging/page";

import type { Activation, GlicCommandMap, GlicReportMap } from "./bridge-vocab.ts";
import type { Frame } from "./frame.ts";
import type { ClipEvent, SessionState, View } from "./plugin-api.ts";

/** The session as the bridge polls it: the plugin's state and, when it changed, the view's text. */
export interface BridgeSession extends Omit<SessionState, "isWanted"> {
  view: View | null;
}

export const BridgeMessage = {
  PRESENT: "present",
  ACTIVATE: "activate",
  CAPTURE: "capture",
  SESSION: "session",
  CLIP: "clip"
} as const;

interface BridgeProtocolMap extends GlicCommandMap, GlicReportMap {
  [BridgeMessage.PRESENT](): Activation | null;
  [BridgeMessage.ACTIVATE](data: Activation): void;
  [BridgeMessage.CAPTURE](): Frame | null;
  [BridgeMessage.SESSION](): BridgeSession | null;
  [BridgeMessage.CLIP](data: { event: ClipEvent }): string | null;
}

/** Between the bridge in the page's world and the relay in the extension's, over DOM events. */
export const bridgeMessenger = defineCustomEventMessaging<BridgeProtocolMap>({ namespace: "code-walkthrough-glic@1" });
