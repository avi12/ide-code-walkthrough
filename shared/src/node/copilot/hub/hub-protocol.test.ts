import { describe, expect, it } from "vitest";

import { accessToken } from "@/shared/src/node/copilot/auth/access.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import type { HubFrame } from "./hub-protocol.ts";
import { chatCall, chatUrl, HANDSHAKE, hubFrames, outcomeOfResult, PING, RECORD_END } from "./hub-protocol.ts";

const ids = {
  session: "abc",
  conversation: "conv"
};

function resultRecord(item: string) {
  return `{"type":2,"invocationId":"0","item":${item}}${RECORD_END}`;
}

function outcomeOf(item: string) {
  const frame = hubFrames(resultRecord(item))[0];
  if (frame?.kind !== "result") {
    throw new Error(`Expected a result, got ${JSON.stringify(frame)}`);
  }

  return frame.outcome;
}

describe("the Copilot hub protocol", () => {
  it("carries the ids, the token and the fixed parameters in the hub url", () => {
    const url = new URL(
      chatUrl({
        ids,
        token: accessToken("t+k"),
        sessionHeaderId: "x-session"
      })
    );
    expect(url.protocol).toBe("wss:");
    expect(url.host).toBe("substrate.office.com");
    expect(url.pathname).toBe("/m365Copilot/Chathub/");
    const query = url.search;
    expect(query).toContain("?chatsessionid=abc&clientrequestid=abc&X-SessionId=x-session&");
    expect(query).toContain("ConversationId=conv&access_token=t%2Bk&source=%22edgeweb%22");
    expect(query.endsWith("scenario=EdgeWebFreeConsumerCopilot")).toBe(true);
  });

  it("makes the chat call one invocation with no plugins", () => {
    const record = chatCall({
      ids,
      prompt: 'Hello "you"'
    });
    expect(record.endsWith(RECORD_END)).toBe(true);
    const call: {
      target: string;
      type: number;
      arguments: {
        message: { text: string };
        plugins: unknown[];
        isStartOfSession: boolean;
      }[];
    } = JSON.parse(record.slice(0, -1));
    expect(call.target).toBe("chat");
    expect(call.type).toBe(4);
    expect(call.arguments[0]?.message.text).toBe('Hello "you"');
    expect(call.arguments[0]?.plugins).toEqual([]);
    expect(call.arguments[0]?.isStartOfSession).toBe(true);
  });

  it("ends the handshake and the ping with a record separator", () => {
    expect(HANDSHAKE).toBe('{"protocol":"json","version":1}\u001E');
    expect(PING).toBe('{"type":6}\u001E');
  });

  it("reads a handshake answer and updates from one message", () => {
    const frames = hubFrames('{}\u001E{"type":1,"target":"update"}\u001E{"type":6}\u001E');
    const expected: readonly HubFrame[] = [{ kind: "handshake-accepted" }, { kind: "other" }, { kind: "other" }];
    expect(frames).toEqual(expected);
  });

  it("takes the last untyped bot text as the answer", () => {
    const item =
      '{"conversationId":"c-1","messages":[{"author":"user","text":"q"},' +
      '{"author":"bot","messageType":"Progress","text":"Just a sec"},{"author":"bot","text":" The answer \\n"}],' +
      '"result":{"value":"Success","meteringInformation":[{"hasAccess":true,"remainingAllowance":41}]}}';
    expect(outcomeOf(item)).toEqual({
      kind: "answered",
      text: "The answer",
      conversation: sessionId("c-1"),
      remainingAllowance: 41
    });
  });

  it("names the reset of a spent allowance", () => {
    const item =
      '{"messages":[{"author":"bot","text":"You have reached your daily limit."}],' +
      '"result":{"value":"OutOfCredits","meteringInformation":[{"meterError":"Limit","hasAccess":false,' +
      '"remainingAllowance":0,"resetAt":"2026-11-11T00:00:00+00:00"}]}}';
    expect(outcomeOf(item)).toEqual({
      kind: "allowance-spent",
      resetAt: Date.parse("2026-11-11T00:00:00Z")
    });
  });

  it("keeps the hub's reason for a refused message", () => {
    const item = '{"result":{"value":"InvalidRequest","errorCode":"MultipleRequestsNotSupported"}}';
    expect(outcomeOf(item)).toEqual({
      kind: "failed",
      reason: "Microsoft Copilot refused the message: InvalidRequest: MultipleRequestsNotSupported"
    });
  });

  it("ends the call on a close without a result", () => {
    expect(hubFrames('{"type":7,"error":"Server timeout"}\u001E')).toEqual([
      {
        kind: "ended",
        reason: "Server timeout"
      }
    ]);
    expect(outcomeOfResult({})).toEqual({
      kind: "failed",
      reason: "Microsoft Copilot answered with no text."
    });
  });
});
