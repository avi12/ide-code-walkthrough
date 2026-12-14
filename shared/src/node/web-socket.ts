// Node's global (undici) WebSocket takes request headers, which the DOM library's type of the same global does not say;
// a plugin whose sources are checked with both libraries opens such a socket through this one constructor type.
type NodeWebSocketConstructor = new (
  url: string,
  init?: string | string[] | { headers: Record<string, string> }
) => WebSocket;

/** A socket carrying `headers`. The global is read at the call, so a test that stubs it is heard. */
export function openNodeWebSocket({ url, headers }: { url: string; headers: Record<string, string> }) {
  const constructor: NodeWebSocketConstructor = WebSocket;
  return new constructor(url, { headers });
}
