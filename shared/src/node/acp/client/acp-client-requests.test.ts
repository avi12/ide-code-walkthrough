import operatingSystem from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { duringPrompt, run, useAcpProject } from "./acp-client-test-support.ts";

const PERMISSION_OPTIONS = [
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

describe("AcpClient", () => {
  const { connect, root } = useAcpProject();

  /** What the client answers a request the agent makes of it while a prompt runs. */
  async function replyTo({ method, params }: { method: string; params: Record<string, unknown> }) {
    const { agent, client } = connect(
      duringPrompt(fake =>
        fake.say({
          id: 100,
          method,
          params
        })
      )
    );
    await run({ client }).outcome;
    return agent.replies.find(reply => reply["id"] === 100);
  }

  it.each([
    ["edit", PERMISSION_OPTIONS, "selected", "no"],
    ["read", PERMISSION_OPTIONS, "selected", "yes"],
    ["execute", [], "cancelled", undefined]
  ])("answers a permission request to %s, offered %j, with %s %s", async (kind, options, outcome, optionId) => {
    const reply = await replyTo({
      method: "session/request_permission",
      params: {
        toolCall: {
          kind
        },
        options
      }
    });
    expect(reply?.["result"]).toEqual({
      outcome: {
        outcome,
        optionId
      }
    });
  });

  it("serves reads inside the project and refuses outside it", async () => {
    const file = path.join(root(), "src/a.txt");
    function read(params: Record<string, unknown>) {
      return replyTo({
        method: "fs/read_text_file",
        params: {
          sessionId: "s1",
          ...params
        }
      });
    }

    expect((await read({ path: file }))?.["result"]).toEqual({ content: "one\ntwo\nthree" });
    const part = await read({
      path: file,
      line: 2,
      limit: 1
    });
    expect(part?.["result"]).toEqual({ content: "two" });
    const outside = await read({ path: path.join(operatingSystem.tmpdir(), "acp-outside.txt") });
    expect(outside?.["error"]).toMatchObject({ message: expect.stringContaining("outside the project") });
    expect((await read({}))?.["error"]).toMatchObject({ code: -32_602 });
  });

  it("refuses writes and unknown methods", async () => {
    const write = await replyTo({
      method: "fs/write_text_file",
      params: {
        path: path.join(root(), "x"),
        content: "x"
      }
    });
    expect(write?.["error"]).toMatchObject({ message: expect.stringContaining("read-only") });
    const unknown = await replyTo({
      method: "terminal/create",
      params: {}
    });
    expect(unknown?.["error"]).toMatchObject({ code: -32_601 });
  });
});
