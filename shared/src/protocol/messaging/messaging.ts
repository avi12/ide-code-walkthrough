// The page's side of the messaging, in the shape of `@webext-core/messaging`: `sendMessage(name, data)` and
// `onMessage(name, listener)`, typed by the ProtocolMaps. The library's own messengers run on `chrome.runtime`,
// `window.postMessage` or DOM events and frame messages their own way, and it exports no way to give it another
// transport, so this one runs on whatever the host of the page offers.
import type { z } from "zod";

import { HOST_SCHEMAS } from "@/shared/src/protocol/schema/schemas.ts";
import { trusted } from "@/shared/src/trust.ts";
import { isRecord } from "@/shared/src/walkthrough/parsing/fenced-blocks.ts";

import type { HostProtocolMap, WalkthroughProtocolMap, WebviewMessage } from "./protocol-map.ts";

/** How a page reaches its host: `acquireVsCodeApi()` and window events in VS Code. */
interface Transport {
  post(message: WebviewMessage): unknown;
  /** Hands every message that arrives to `listener`; returns the function that stops. */
  listen(listener: (data: unknown) => void): () => void;
}

/** A message's name, then its data when it carries any. */
type SendArguments<Name extends keyof WalkthroughProtocolMap> = WalkthroughProtocolMap[Name] extends undefined
  ? [name: Name]
  : [name: Name, data: WalkthroughProtocolMap[Name]];

interface ReceivedMessage<Name extends keyof HostProtocolMap> {
  readonly type: Name;
  readonly data: HostProtocolMap[Name];
}

const hostSchemas: { readonly [Name in keyof HostProtocolMap]: z.ZodType<HostProtocolMap[Name]> } = HOST_SCHEMAS;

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

        const schema: z.ZodType<HostProtocolMap[Name]> = hostSchemas[name];
        const result = schema.safeParse(message["data"]);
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
