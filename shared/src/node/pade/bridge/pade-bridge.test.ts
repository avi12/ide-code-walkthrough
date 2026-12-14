import { describe, expect, it } from "vitest";

import { padeEndpoint, padeSessionId, PadeToken } from "@/shared/src/node/pade/types.ts";
import type { BridgeLink } from "@/shared/src/node/pade/types.ts";

import { createLineSplitter, prepareReply, runExchange } from "./bridge-exchange.ts";
import type { BridgeConnection } from "./bridge-exchange.ts";
import {
  FAILURE_DESCRIPTIONS,
  helloLine,
  isBridgeEndpoint,
  isWithinSizeLimit,
  MAXIMUM_LINE_BYTES,
  MAXIMUM_TEXT_BYTES,
  parseBridgeFile,
  parseGreeting,
  parseSubmitReply,
  sanitize,
  submitLine
} from "./bridge-protocol.ts";

/** A bridge token of the right shape, made up for these tests. */
const FAKE_TOKEN = "0".repeat(32);

describe("bridge protocol", () => {
  const bridgeFile = JSON.stringify({
    protocolVersion: 1,
    projectRoot: "C:\\repositories\\me\\pade",
    endpoint: "\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",
    token: FAKE_TOKEN,
    processId: 33200,
    session: {
      id: "pane-7",
      agent: "claude",
      conversationId: "c71f16c2"
    },
    updatedAt: 1794300102495
  });

  it("hello carries the version and token on one line", () => {
    const text = helloLine(new PadeToken("secret"));

    expect(text.endsWith("\n") && text.split("\n").length === 2).toBe(true);
    expect(JSON.parse(text)).toEqual({
      type: "hello",
      protocolVersion: 1,
      token: "secret"
    });
  });

  it("a submit escapes the newlines of its text", () => {
    const text = submitLine({
      requestId: 3,
      session: padeSessionId("pane-7"),
      text: "a\nb"
    });

    expect(text.split("\n")).toHaveLength(2);
    expect(JSON.parse(text)).toEqual({
      type: "submit",
      requestId: 3,
      sessionId: "pane-7",
      text: "a\nb"
    });
  });

  it("greetings parse into their kinds", () => {
    expect(parseGreeting('{"type":"welcome","protocolVersion":1}')).toEqual({ kind: "welcome" });
    expect(parseGreeting('{"type":"versionMismatch","protocolVersion":2}')).toEqual({
      kind: "versionMismatch",
      protocolVersion: 2
    });
    expect(parseGreeting('{"type":"welcome","protocolVersion":2}')).toEqual({ kind: "unreadable" });
    expect(parseGreeting("busy")).toEqual({ kind: "unreadable" });
  });

  it("submit replies map to outcomes", () => {
    expect(
      parseSubmitReply({
        text: '{"type":"delivered","requestId":4}',
        requestId: 4
      })
    ).toEqual({ kind: "delivered" });
    expect(
      parseSubmitReply({
        text: '{"type":"sessionGone","requestId":4}',
        requestId: 4
      })
    ).toEqual({ kind: "sessionGone" });
    expect(
      parseSubmitReply({
        text: '{"type":"failed","requestId":4,"reason":"tooLarge"}',
        requestId: 4
      })
    ).toEqual({
      kind: "failed",
      message: FAILURE_DESCRIPTIONS.tooLarge
    });
  });

  it("a reply to another request is a failure", () => {
    expect(
      parseSubmitReply({
        text: '{"type":"delivered","requestId":5}',
        requestId: 4
      }).kind
    ).toBe("failed");
  });

  it("sanitizing keeps newlines and tabs and drops control characters", () => {
    expect(sanitize("  first\r\nsecond\rthird\tcolumn\u001b[201~\u0007  ")).toBe("first\nsecond\nthird\tcolumn[201~");
  });

  it("the size limit counts UTF-8 bytes", () => {
    expect(isWithinSizeLimit("a".repeat(MAXIMUM_TEXT_BYTES))).toBe(true);
    expect(isWithinSizeLimit("\u05d0".repeat(MAXIMUM_TEXT_BYTES / 2 + 1))).toBe(false);
  });

  it("a discovery file parses whole", () => {
    const file = parseBridgeFile(bridgeFile);

    expect(file).toMatchObject({
      projectRoot: "C:\\repositories\\me\\pade",
      endpoint: "\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",
      processId: 33200,
      session: "pane-7",
      agent: "claude",
      conversationId: "c71f16c2",
      updatedAt: 1794300102495
    });
    expect(file?.token.reveal()).toBe(FAKE_TOKEN);
  });

  it("the token never appears in a printed or serialized file", () => {
    const file = parseBridgeFile(bridgeFile);

    expect(JSON.stringify(file)).not.toContain(FAKE_TOKEN);
    expect(String(file?.token)).toBe("PadeToken(***)");
  });

  it("a discovery file of another version or missing its session is ignored", () => {
    expect(parseBridgeFile(bridgeFile.replace('"protocolVersion":1', '"protocolVersion":2'))).toBeUndefined();
    expect(parseBridgeFile(bridgeFile.replace('"id":"pane-7",', ""))).toBeUndefined();
  });

  it("an agent PADE knows but the extension does not stays unknown", () => {
    expect(parseBridgeFile(bridgeFile.replace('"agent":"claude"', '"agent":"muse"'))?.agent).toBeUndefined();
  });

  it("only PADE's own pipe names are endpoints", () => {
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-4d9d378c"),
        isWindows: true
      })
    ).toBe(true);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-pty-host-4d9d"),
        isWindows: true
      })
    ).toBe(false);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-..\\x"),
        isWindows: true
      })
    ).toBe(false);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("/home/me/.pade/ide-bridge/b.sock"),
        isWindows: false
      })
    ).toBe(true);
  });
});

describe("bridge exchange", () => {
  const link: BridgeLink = {
    kind: "bridge",
    endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-1"),
    token: new PadeToken("secret"),
    padeSessionId: padeSessionId("pane-7"),
    agent: undefined
  };

  async function exchange(server: string) {
    const incoming = server
      .split("\n")
      .filter(text => text !== "")
      .map(text => text.replace(/\r$/, ""));
    const sent: string[] = [];
    const connection: BridgeConnection = {
      write(text) {
        sent.push(text);
        return Promise.resolve();
      },
      readLine: () => Promise.resolve(incoming.shift())
    };
    return {
      outcome: await runExchange({
        connection,
        link,
        text: "why?",
        requestId: 9
      }),
      sent
    };
  }

  it("a welcomed submit is delivered", async () => {
    const { outcome, sent } = await exchange(
      '{"type":"welcome","protocolVersion":1}\n{"type":"delivered","requestId":9}\n'
    );

    expect(outcome).toEqual({ kind: "delivered" });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain('"sessionId":"pane-7"');
  });

  it("a closed connection after hello means the token was refused", async () => {
    const { outcome, sent } = await exchange("");

    expect(outcome).toEqual({
      kind: "failed",
      message: "PADE refused the bridge token"
    });
    expect(sent.join("")).not.toContain("submit");
  });

  it("a version mismatch never submits", async () => {
    const { outcome, sent } = await exchange('{"type":"versionMismatch","protocolVersion":2}\n');

    expect(outcome.kind).toBe("failed");
    expect(sent.join("")).not.toContain("submit");
  });

  it("a gone session is reported", async () => {
    const { outcome } = await exchange(
      '{"type":"welcome","protocolVersion":1}\r\n{"type":"sessionGone","requestId":9}\n'
    );

    expect(outcome).toEqual({ kind: "sessionGone" });
  });

  it("an endless line is cut off", () => {
    expect(() => createLineSplitter().push(Buffer.alloc(MAXIMUM_LINE_BYTES + 1, "a"))).toThrow();
  });

  it("lines split across chunks come out whole, without their carriage return", () => {
    const splitter = createLineSplitter();

    expect(splitter.push(Buffer.from('{"a":'))).toEqual([]);
    expect(splitter.push(Buffer.from("1}\r\n{}\n"))).toEqual(['{"a":1}', "{}"]);
  });

  it("an empty or oversize reply is refused before connecting", () => {
    expect(
      prepareReply({
        link,
        text: " \u0007 ",
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link,
        text: "a".repeat(MAXIMUM_TEXT_BYTES + 1),
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link: {
          ...link,
          endpoint: padeEndpoint("\\\\.\\pipe\\other")
        },
        text: "hi",
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link,
        text: "hi\r\n",
        isWindows: true
      })
    ).toEqual({
      kind: "ready",
      text: "hi"
    });
  });
});
