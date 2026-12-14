// The page's side of the messaging, in the shape of `@webext-core/messaging`: `sendMessage(name, data)` and
// `onMessage(name, listener)`, typed by the ProtocolMaps. The library's own messengers run on `chrome.runtime`,
// `window.postMessage` or DOM events and frame messages their own way, and it exports no way to give it another
// transport, so this one runs on whatever the host of the page offers.
import type { z } from "zod";

import { HOST_SCHEMAS } from "@/shared/src/protocol/schema/schemas.ts";
import { trusted } from "@/shared/src/trust.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import type { WebviewMessage } from "./messages.ts";
import type { GetDataType, HostProtocolMap, WalkthroughProtocolMap } from "./protocol-map.ts";
import { FLAT_HOST_MESSAGES } from "./protocol-map.ts";

const FLAT: ReadonlySet<string> = new Set(FLAT_HOST_MESSAGES);

/** How a page reaches its host: `acquireVsCodeApi()` and window events in VS Code. */
export interface Transport {
  post(message: WebviewMessage): unknown;
  /** Hands every message that arrives to `listener`; returns the function that stops. */
  listen(listener: (data: unknown) => void): () => void;
}

/** A message's name, then its data when it carries any. */
export type SendArguments<Name extends keyof WalkthroughProtocolMap> =
  GetDataType<WalkthroughProtocolMap[Name]> extends undefined
    ? [name: Name]
    : [name: Name, data: GetDataType<WalkthroughProtocolMap[Name]>];

export interface ReceivedMessage<Name extends keyof HostProtocolMap> {
  readonly type: Name;
  readonly data: GetDataType<HostProtocolMap[Name]>;
}

export function definePageMessaging(transport: Transport) {
  return {
    sendMessage<Name extends keyof WalkthroughProtocolMap>(...[type, data]: SendArguments<Name>) {
      transport.post(
        trusted<WebviewMessage>({
          ...(isRecord(data) ? data : {}),
          type
        })
      );
    },
    /** Calls `onReceived` with each well-formed `name` message; returns the function that stops. */
    onMessage<Name extends keyof HostProtocolMap>(
      ...[name, onReceived]: [name: Name, onReceived: (message: ReceivedMessage<Name>) => unknown]
    ) {
      return transport.listen(message => {
        const isNamed = isRecord(message) && message["type"] === name;
        if (!isNamed) {
          return;
        }

        const schema: z.ZodType<GetDataType<HostProtocolMap[Name]>> = HOST_SCHEMAS[name];
        const result = schema.safeParse(FLAT.has(name) ? message : message["data"]);
        if (result.success) {
          onReceived({
            type: name,
            data: result.data
          });
        }
      });
    }
  };
}
