import { describe, expect, it } from "vitest";

import { parseJson } from "@/shared/src/agent/tools/json.ts";
import { rpcLineSchema } from "@/shared/src/walkthrough/contracts/visual-studio.ts";
import { RpcChannel, UNKNOWN_METHOD } from "@/visualstudio/host/src/rpc/rpc-channel.ts";
import type { MessageHandler } from "@/visualstudio/host/src/rpc/rpc-channel.ts";

function channelWith(handler: MessageHandler) {
  const written: string[] = [];
  const logged: string[] = [];
  const channel = new RpcChannel({
    sink: {
      write(line) {
        written.push(line);
      }
    },
    log(message) {
      logged.push(message);
    }
  });
  channel.handleWith(handler);
  return {
    channel,
    written,
    logged
  };
}

const NOTHING_KNOWN = {
  request: () => undefined,
  notify: () => false
} satisfies MessageHandler;

function parsedLines(written: readonly string[]) {
  return written.map(line => {
    const parsed: unknown = JSON.parse(line);
    return parsed;
  });
}

describe("rpcLineSchema", () => {
  function parseLine(line: string) {
    return rpcLineSchema.safeParse(parseJson(line)).data;
  }

  it("tells requests, notifications, results and errors apart", () => {
    expect(parseLine('{"id":1,"method":"voices","params":{}}')).toEqual({
      kind: "request",
      id: 1,
      method: "voices",
      params: {}
    });
    expect(parseLine('{"method":"shutdown"}')).toEqual({
      kind: "notification",
      method: "shutdown",
      params: {}
    });
    expect(parseLine('{"id":2,"result":null}')).toEqual({
      kind: "result",
      id: 2,
      result: null
    });
    expect(parseLine('{"id":3,"error":"no"}')).toEqual({
      kind: "error",
      id: 3,
      error: "no"
    });
  });

  it("refuses what is not a message", () => {
    const malformed = [
      "not json",
      "[]",
      '{"id":0,"method":"x"}',
      '{"id":1.5,"result":1}',
      '{"method":"x","params":[]}',
      '{"id":4}'
    ];
    for (const line of malformed) {
      expect(parseLine(line), line).toBeUndefined();
    }
  });
});

describe("RpcChannel", () => {
  it("writes one line per message, each ended by a newline", () => {
    const { channel, written } = channelWith(NOTHING_KNOWN);
    channel.notify({
      method: "context",
      params: {
        canNext: true
      }
    });
    expect(written).toEqual(['{"method":"context","params":{"canNext":true}}\n']);
  });

  it("numbers its requests and settles each by its answer", async () => {
    const { channel, written } = channelWith(NOTHING_KNOWN);
    const first = channel.request({
      method: "secrets/get",
      params: {
        name: "a"
      }
    });
    const second = channel.request({
      method: "secrets/get",
      params: {
        name: "b"
      }
    });
    expect(parsedLines(written)).toEqual([
      {
        id: 1,
        method: "secrets/get",
        params: {
          name: "a"
        }
      },
      {
        id: 2,
        method: "secrets/get",
        params: {
          name: "b"
        }
      }
    ]);

    channel.receive('{"id":2,"error":"denied"}');
    channel.receive('{"id":1,"result":"value"}');
    await expect(first).resolves.toBe("value");
    await expect(second).rejects.toThrow("denied");
  });

  it("answers a request with its handler's result, or its failure", async () => {
    const { channel, written } = channelWith({
      request: ({ method }) => (method === "ok" ? Promise.resolve({ done: true }) : Promise.reject(new Error("broke"))),
      notify: () => true
    });
    channel.receive('{"id":7,"method":"ok","params":{}}');
    channel.receive('{"id":8,"method":"bad","params":{}}');
    await new Promise(resolve => {
      setImmediate(resolve);
    });
    expect(parsedLines(written)).toEqual([
      {
        id: 7,
        result: {
          done: true
        }
      },
      {
        id: 8,
        error: "broke"
      }
    ]);
  });

  it("answers an unknown request with an error and logs malformed lines and unknown notifications", () => {
    const { channel, written, logged } = channelWith(NOTHING_KNOWN);
    channel.receive('{"id":5,"method":"nope","params":{}}');
    channel.receive("{oops");
    channel.receive('{"method":"nope"}');
    expect(parsedLines(written)).toEqual([
      {
        id: 5,
        error: `${UNKNOWN_METHOD}: nope`
      }
    ]);
    expect(logged).toHaveLength(3);
  });

  it("fails what is pending when it closes", async () => {
    const { channel } = channelWith(NOTHING_KNOWN);
    const pending = channel.request({
      method: "secrets/get",
      params: {
        name: "a"
      }
    });
    channel.close();
    await expect(pending).rejects.toThrow();
  });
});
