import { z } from "zod";

import { createGuard } from "@/shared/src/guard.ts";

// Node's global (undici) WebSocket takes request headers, which the DOM library's type of the same global does not say;
// a plugin whose sources are checked with both libraries opens such a socket through this one constructor type.
type NodeWebSocketConstructor = new (
  url: string,
  init?: string | string[] | { headers: Record<string, string> }
) => WebSocket;

const isNodeWebSocketConstructor = createGuard(
  z.custom<NodeWebSocketConstructor>(value => typeof value === "function")
);

/** A socket carrying `headers`. The global is read at the call, so a test that stubs it is heard. */
export function openNodeWebSocket({ url, headers }: { url: string; headers: Record<string, string> }) {
  if (!isNodeWebSocketConstructor(WebSocket)) {
    throw new TypeError("This runtime has no WebSocket constructor");
  }

  return new WebSocket(url, { headers });
}
