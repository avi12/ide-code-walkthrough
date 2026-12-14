import { describe, expect, it } from "vitest";

import { run, useAcpProject } from "./acp-client-test-support.ts";

describe("AcpClient", () => {
  const { connect } = useAcpProject();

  it("fails when the agent exits mid-run", async () => {
    const { client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.exit();
          return "silent";
        }

        return undefined;
      }
    });

    expect(await run({ client }).outcome).toMatchObject({
      kind: "failed",
      reason: "agent-exited"
    });
  });

  it("fails fast when the agent is already gone", async () => {
    const { agent, client } = connect();
    agent.exit();
    await new Promise<void>(resolve => setTimeout(resolve, 10));

    expect(await run({ client }).outcome).toMatchObject({
      kind: "failed",
      reason: "agent-exited"
    });
  });

  it("ignores a malformed line and a message that fails the schema", async () => {
    const { client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.sayRaw("not json at all");
          fake.sayRaw('{"jsonrpc":"1.0","method":"x"}');
          fake.sayRaw("[1,2]");
          fake.update({
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "ok"
            }
          });
        }

        return undefined;
      }
    });
    const { signals, outcome } = run({ client });

    expect(await outcome).toEqual({
      kind: "completed",
      stopReason: "end_turn"
    });
    expect(signals.filter(signal => signal.kind === "text-delta")).toEqual([
      {
        kind: "text-delta",
        text: "ok"
      }
    ]);
  });

  it("reports auth_required as a typed failure naming the methods", async () => {
    const { client } = connect({
      onRequest(method) {
        if (method === "initialize") {
          return {
            protocolVersion: 1,
            authMethods: [
              {
                id: "oauth",
                name: "Sign in with Google"
              }
            ]
          };
        }

        if (method === "session/new") {
          return {
            error: {
              code: -32_000,
              message: "auth_required"
            }
          };
        }

        return undefined;
      }
    });
    const outcome = await run({ client }).outcome;

    expect(outcome).toMatchObject({
      kind: "failed",
      reason: "auth-required"
    });
    expect(outcome.kind === "failed" ? outcome.message : "").toContain("Sign in with Google");
  });
});
