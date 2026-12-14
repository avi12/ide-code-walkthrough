import { afterEach, describe, expect, it, vi } from "vitest";

import { accessToken } from "@/shared/src/node/copilot/auth/access.ts";

import { HANDSHAKE, PING, RECORD_END } from "./hub-protocol.ts";
import type { HubSocketHandlers, HubTimings, OpenHubSocket } from "./hub-socket.ts";
import { chatOnHub } from "./hub-socket.ts";

const TIMINGS: HubTimings = {
  timeoutMs: 1_000,
  answerTimeoutMs: 5_000,
  pingIntervalMs: 1_000
};

const answerRecord =
  '{"type":2,"item":{"conversationId":"c","messages":[{"author":"bot","text":"Hi"}],"result":{"value":"Success"}}}' +
  RECORD_END;

interface FakeHub {
  readonly sent: string[];
  isClosed: boolean;
  handlers: HubSocketHandlers | undefined;
  url: string;
  readonly open: OpenHubSocket;
}

function createFakeHub() {
  const hub: FakeHub = {
    sent: [],
    isClosed: false,
    handlers: undefined,
    url: "",
    open({ url, handlers }) {
      hub.url = url;
      hub.handlers = handlers;
      return {
        send: text => hub.sent.push(text),
        close: () => (hub.isClosed = true)
      };
    }
  };
  return hub;
}

function chat({ hub, signal = new AbortController().signal }: { hub: FakeHub; signal?: AbortSignal }) {
  return chatOnHub({
    token: accessToken("tok"),
    prompt: "Hello",
    signal,
    openSocket: hub.open,
    timings: TIMINGS
  });
}

afterEach(() => vi.useRealTimers());

describe("chatOnHub", () => {
  it("handshakes, sends the call after the hub accepts, and returns the answer", async () => {
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    expect(hub.sent).toEqual([HANDSHAKE]);
    hub.handlers?.onText(`{}${RECORD_END}`);
    expect(hub.sent).toHaveLength(2);
    expect(hub.sent[1]).toContain('"target":"chat"');
    expect(hub.url).toContain("access_token=tok");
    hub.handlers?.onText(answerRecord);
    expect(await outcome).toMatchObject({
      kind: "answered",
      text: "Hi"
    });
    expect(hub.isClosed).toBe(true);
  });

  it("reports a failure before the socket opens as a refused token", async () => {
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onError("nope");
    expect(await outcome).toEqual({ kind: "token-refused" });
  });

  it("fails when the hub closes mid-call", async () => {
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    hub.handlers?.onClose(1006, "gone");
    expect(await outcome).toEqual({
      kind: "failed",
      reason: "The Copilot hub closed the connection (1006 gone)",
      network: "unsent"
    });
  });

  it("is cancelled by the signal", async () => {
    const hub = createFakeHub();
    const controller = new AbortController();
    const outcome = chat({
      hub,
      signal: controller.signal
    });
    hub.handlers?.onOpen();
    controller.abort();
    expect(await outcome).toEqual({ kind: "cancelled" });
    expect(hub.isClosed).toBe(true);
  });

  it("pings while waiting and gives up after the answer timeout", async () => {
    vi.useFakeTimers();
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    hub.handlers?.onText(`{}${RECORD_END}`);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(hub.sent.filter(text => text === PING)).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await outcome).toEqual({
      kind: "failed",
      reason: "Microsoft Copilot did not answer within 0 min"
    });
  });

  it("marks a drop after the prompt went out, so it is not sent again freely", async () => {
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    hub.handlers?.onText(`{}${RECORD_END}`);
    hub.handlers?.onClose(1006, "gone");
    expect(await outcome).toMatchObject({ network: "dropped" });
  });

  it("waits on for a long answer that keeps arriving", async () => {
    vi.useFakeTimers();
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    hub.handlers?.onText(`{}${RECORD_END}`);
    for (let update = 0; update < 3; update += 1) {
      await vi.advanceTimersByTimeAsync(4_000);
      hub.handlers?.onText(`{"type":1}${RECORD_END}`);
    }
    hub.handlers?.onText(answerRecord);
    expect(await outcome).toMatchObject({ kind: "answered" });
  });

  it("fails when the handshake is never answered", async () => {
    vi.useFakeTimers();
    const hub = createFakeHub();
    const outcome = chat({ hub });
    hub.handlers?.onOpen();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await outcome).toEqual({
      kind: "failed",
      reason: "The Copilot hub did not answer within 1 s",
      network: "unsent"
    });
  });
});
