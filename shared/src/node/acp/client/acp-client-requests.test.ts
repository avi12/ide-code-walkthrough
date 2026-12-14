import operatingSystem from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { replyTo, run, useAcpProject } from "./acp-client-test-support.ts";

describe("AcpClient", () => {
  const { connect, root } = useAcpProject();

  it("rejects a permission request, but allows a plain read", async () => {
    const options = [
      {
        optionId: "yes",
        name: "Allow",
        kind: "allow_once"
      },
      {
        optionId: "no",
        name: "Reject",
        kind: "reject_once"
      }
    ];
    const { agent, client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.say({
            id: 100,
            method: "session/request_permission",
            params: {
              toolCall: {
                kind: "edit"
              },
              options
            }
          });
          fake.say({
            id: 101,
            method: "session/request_permission",
            params: {
              toolCall: {
                kind: "read"
              },
              options
            }
          });
          fake.say({
            id: 102,
            method: "session/request_permission",
            params: {
              toolCall: {
                kind: "execute"
              },
              options: []
            }
          });
        }

        return undefined;
      }
    });
    await run({ client }).outcome;

    expect(
      replyTo({
        agent,
        id: 100
      })?.["result"]
    ).toEqual({
      outcome: {
        outcome: "selected",
        optionId: "no"
      }
    });
    expect(
      replyTo({
        agent,
        id: 101
      })?.["result"]
    ).toEqual({
      outcome: {
        outcome: "selected",
        optionId: "yes"
      }
    });
    expect(
      replyTo({
        agent,
        id: 102
      })?.["result"]
    ).toEqual({
      outcome: {
        outcome: "cancelled"
      }
    });
  });

  it("serves reads inside the project and refuses outside it", async () => {
    const outside = path.join(operatingSystem.tmpdir(), "acp-outside.txt");
    const { agent, client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.say({
            id: 100,
            method: "fs/read_text_file",
            params: {
              sessionId: "s1",
              path: path.join(root(), "src/a.txt")
            }
          });
          fake.say({
            id: 101,
            method: "fs/read_text_file",
            params: {
              sessionId: "s1",
              path: path.join(root(), "src/a.txt"),
              line: 2,
              limit: 1
            }
          });
          fake.say({
            id: 102,
            method: "fs/read_text_file",
            params: {
              sessionId: "s1",
              path: outside
            }
          });
          fake.say({
            id: 103,
            method: "fs/read_text_file",
            params: {
              sessionId: "s1"
            }
          });
        }

        return undefined;
      }
    });
    await run({ client }).outcome;

    expect(
      replyTo({
        agent,
        id: 100
      })?.["result"]
    ).toEqual({ content: "one\ntwo\nthree" });
    expect(
      replyTo({
        agent,
        id: 101
      })?.["result"]
    ).toEqual({ content: "two" });
    expect(
      replyTo({
        agent,
        id: 102
      })?.["error"]
    ).toMatchObject({ message: expect.stringContaining("outside the project") });
    expect(
      replyTo({
        agent,
        id: 103
      })?.["error"]
    ).toMatchObject({ code: -32_602 });
  });

  it("refuses writes and unknown methods", async () => {
    const { agent, client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.say({
            id: 100,
            method: "fs/write_text_file",
            params: {
              path: path.join(root(), "x"),
              content: "x"
            }
          });
          fake.say({
            id: 101,
            method: "terminal/create",
            params: {}
          });
        }

        return undefined;
      }
    });
    await run({ client }).outcome;

    expect(
      replyTo({
        agent,
        id: 100
      })?.["error"]
    ).toMatchObject({ message: expect.stringContaining("read-only") });
    expect(
      replyTo({
        agent,
        id: 101
      })?.["error"]
    ).toMatchObject({ code: -32_601 });
  });
});
