import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { brand } from "@/shared/src/brand.ts";

import { LiveClient } from "./live-client.ts";
import type { LiveClosure, LiveConnection, LiveSocket, SocketHandlers } from "./live-client.ts";
import type { ClientMessage } from "./live-messages.ts";
import { GeminiApiKey, resumeHandle } from "./live-types.ts";
import type { ResumeHandle } from "./live-types.ts";
import type { ServerEvent } from "./server-messages.ts";

class FakeSocket implements LiveSocket {
  readonly sent: string[] = [];
  isClosed = false;
  constructor(
    readonly url: string,
    readonly handlers: SocketHandlers
  ) {}
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.isClosed = true;
  }
}

function setUp() {
  const sockets: FakeSocket[] = [];
  const connections: LiveConnection[] = [];
  const events: ServerEvent[] = [];
  const closures: LiveClosure[] = [];
  const handles: (ResumeHandle | undefined)[] = [];
  const client = new LiveClient({
    apiKey: new GeminiApiKey("k e/y"),
    setup(handle) {
      handles.push(handle);
      return brand<ClientMessage>("setup");
    },
    events: {
      onConnection: connection => connections.push(connection),
      onEvent: event => events.push(event),
      onClosed: closure => closures.push(closure)
    },
    open({ url, handlers }) {
      const socket = new FakeSocket(url, handlers);
      sockets.push(socket);
      return socket;
    },
    connectTimeoutMs: 1000
  });
  function socketAt(index: number) {
    const socket = sockets[index];
    if (socket === undefined) {
      throw new Error(`no socket ${index}`);
    }

    return socket;
  }
  return {
    client,
    sockets,
    socketAt,
    connections,
    events,
    closures,
    handles
  };
}

const SETUP_COMPLETE = '{"setupComplete":{}}';

describe("LiveClient", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("sends the setup on open with the key url-encoded, and is ready after setupComplete", () => {
    const { client, socketAt, connections, handles } = setUp();
    client.start();
    const socket = socketAt(0);
    expect(socket.url).toContain("?key=k%20e%2Fy");
    socket.handlers.onOpen();
    expect(socket.sent).toEqual(["setup"]);
    expect(handles).toEqual([undefined]);
    client.send(brand<ClientMessage>("early"));
    socket.handlers.onMessage(SETUP_COMPLETE);
    client.send(brand<ClientMessage>("late"));
    expect(socket.sent).toEqual(["setup", "late"]);
    expect(connections).toEqual(["connecting", "ready"]);
  });

  it("passes the other events on", () => {
    const { client, socketAt, events } = setUp();
    client.start();
    socketAt(0).handlers.onMessage('{"serverContent":{"turnComplete":true}}');
    expect(events).toEqual([{ kind: "turnComplete" }]);
  });

  it("on goAway resumes on a second connection and switches over once it is set up", () => {
    const { client, socketAt, sockets, connections, handles, closures } = setUp();
    client.start();
    socketAt(0).handlers.onOpen();
    socketAt(0).handlers.onMessage(SETUP_COMPLETE);
    socketAt(0).handlers.onMessage('{"sessionResumptionUpdate":{"newHandle":"h1","resumable":true},"goAway":{}}');
    expect(sockets).toHaveLength(2);
    socketAt(1).handlers.onOpen();
    expect(handles).toEqual([undefined, resumeHandle("h1")]);
    socketAt(1).handlers.onMessage(SETUP_COMPLETE);
    expect(socketAt(0).isClosed).toBe(true);
    socketAt(0).handlers.onClose(1000, "bye");
    expect(closures).toEqual([]);
    client.send(brand<ClientMessage>("hello"));
    expect(socketAt(1).sent).toEqual(["setup", "hello"]);
    expect(connections).toEqual(["connecting", "ready", "reconnecting", "ready"]);
  });

  it("ends with a setup rejection when the server closes before accepting the setup", () => {
    const { client, socketAt, closures } = setUp();
    client.start();
    socketAt(0).handlers.onOpen();
    socketAt(0).handlers.onClose(1007, "API key not valid");
    expect(closures).toEqual([
      {
        reason: "API key not valid",
        isSetupRejected: true
      }
    ]);
    expect(socketAt(0).isClosed).toBe(true);
  });

  it("ends a set-up session with the close reason, once", () => {
    const { client, socketAt, closures } = setUp();
    client.start();
    socketAt(0).handlers.onMessage(SETUP_COMPLETE);
    socketAt(0).handlers.onClose(1006, "");
    socketAt(0).handlers.onError("late");
    expect(closures).toEqual([
      {
        reason: "The session ended (code 1006)",
        isSetupRejected: false
      }
    ]);
  });

  it("gives up when the connection does not open in time", () => {
    const { client, closures } = setUp();
    client.start();
    vi.advanceTimersByTime(1001);
    expect(closures).toHaveLength(1);
    expect(closures[0]?.reason).toContain("Timed out");
  });

  it("says nothing after close", () => {
    const { client, socketAt, closures, events } = setUp();
    client.start();
    client.close();
    socketAt(0).handlers.onMessage('{"serverContent":{"turnComplete":true}}');
    socketAt(0).handlers.onClose(1000, "bye");
    expect(socketAt(0).isClosed).toBe(true);
    expect(closures).toEqual([]);
    expect(events).toEqual([]);
  });
});
