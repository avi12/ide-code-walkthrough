import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { SessionId } from "@/shared/src/model.ts";

import { run, useAcpProject } from "./acp-client-test-support.ts";

describe("AcpClient", () => {
  const { connect, root } = useAcpProject();

  it("initializes, starts a session and streams the answer", async () => {
    const { agent, client } = connect({
      onRequest(method, _params, fake) {
        if (method === "session/prompt") {
          fake.update({
            sessionUpdate: "agent_thought_chunk",
            content: {
              type: "text",
              text: "hmm"
            }
          });
          fake.update({
            sessionUpdate: "tool_call",
            title: "Reading src/a.txt"
          });
          fake.update({
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "Hel"
            }
          });
          fake.update({
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "lo"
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
    expect(signals).toEqual([
      {
        kind: "session",
        id: "s1"
      },
      {
        kind: "progress",
        text: "Thinking"
      },
      {
        kind: "progress",
        text: "Reading src/a.txt"
      },
      {
        kind: "text-delta",
        text: "Hel"
      },
      {
        kind: "text-delta",
        text: "lo"
      }
    ]);
    const initialize = agent.received[0];
    expect(initialize?.["method"]).toBe("initialize");
    expect(initialize?.["params"]).toMatchObject({
      protocolVersion: 1,
      clientCapabilities: {
        fs: {
          readTextFile: true,
          writeTextFile: false
        },
        terminal: false
      }
    });
    expect(agent.received[1]?.["params"]).toEqual({
      cwd: root(),
      mcpServers: []
    });
    expect(client.session).toBe("s1");
  });

  it("keeps the session for the next prompt", async () => {
    const { agent, client } = connect();
    await run({ client }).outcome;
    await run({ client }).outcome;

    const methods = agent.received.map(message => message["method"]);
    expect(methods.filter(method => method === "session/new")).toHaveLength(1);
    expect(methods.filter(method => method === "session/prompt")).toHaveLength(2);
  });

  it("sends session/cancel and reports the cancelled stop reason", async () => {
    const { client } = connect({
      onRequest(method, params, fake) {
        if (method === "session/prompt") {
          return "silent";
        }

        if (method === "session/cancel") {
          fake.say({
            id: 3,
            result: {
              stopReason: "cancelled"
            }
          });
          expect(params["sessionId"]).toBe("s1");
        }

        return undefined;
      }
    });
    const { outcome } = run({ client });
    await new Promise<void>(resolve => setTimeout(resolve, 20));
    client.cancel();

    expect(await outcome).toEqual({
      kind: "completed",
      stopReason: "cancelled"
    });
  });

  it("loads the earlier session when the agent can, without streaming its replay", async () => {
    const { agent, client } = connect({
      onRequest(method, params, fake) {
        if (method === "initialize") {
          return {
            protocolVersion: 1,
            agentCapabilities: {
              loadSession: true
            }
          };
        }

        if (method === "session/load") {
          fake.update({
            sessionUpdate: "agent_message_chunk",
            content: {
              type: "text",
              text: "OLD"
            }
          });
          expect(params["sessionId"]).toBe("old");
        }

        return undefined;
      }
    });
    const { signals, outcome } = run({
      client,
      resume: brand<SessionId>("old")
    });
    await outcome;

    const methods = agent.received.map(message => message["method"]);
    expect(methods).toContain("session/load");
    expect(methods).not.toContain("session/new");
    expect(client.session).toBe("old");
    expect(signals).toEqual([
      {
        kind: "session",
        id: "old"
      }
    ]);
  });

  it("starts a new session when the agent cannot load, or the load fails", async () => {
    const cannot = connect();
    await run({
      client: cannot.client,
      resume: brand<SessionId>("old")
    }).outcome;
    expect(cannot.agent.received.map(message => message["method"])).not.toContain("session/load");
    expect(cannot.client.session).toBe("s1");

    const fails = connect({
      onRequest(method) {
        if (method === "initialize") {
          return {
            protocolVersion: 1,
            agentCapabilities: {
              loadSession: true
            }
          };
        }

        return method === "session/load"
          ? {
              error: {
                code: -32_002,
                message: "no such session"
              }
            }
          : undefined;
      }
    });
    await run({
      client: fails.client,
      resume: brand<SessionId>("old")
    }).outcome;
    expect(fails.client.session).toBe("s1");
  });
});
