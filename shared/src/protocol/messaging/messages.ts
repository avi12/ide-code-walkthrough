// The wire protocol between the extension host and the two webviews, as discriminated unions on `type`, derived from
// the maps in `protocol-map.ts`.
import type { ChatHostMap, HostWireOf, PageWire, StepHostMap, WalkthroughProtocolMap } from "./protocol-map.ts";

/** Webview to host. */
export type WebviewMessage = {
  [Name in keyof WalkthroughProtocolMap]: PageWire<Name>;
}[keyof WalkthroughProtocolMap];

export type WebviewMessageType = WebviewMessage["type"];

/** Host to the chat webview. */
export type ChatHostMessage = HostWireOf<ChatHostMap>;

/** Host to the step webview. */
export type StepHostMessage = HostWireOf<StepHostMap>;

export type HostMessage = ChatHostMessage | StepHostMessage;
