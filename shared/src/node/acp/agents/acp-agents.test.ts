import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import type { AgentChoice, AgentEvent } from "@/shared/src/agent-contract.ts";
import { acpAgentId, acpAgentName, acpNameOf, parseAgentId } from "@/shared/src/agent-contract.ts";
import { parseAcpConfig } from "@/shared/src/node/acp/wire/acp-config.ts";
import { chooseAgent, createAgentRegistry } from "@/shared/src/node/agents/agent-registry.ts";

import { createAcpAgents } from "./acp-agents.ts";

const FAKE_AGENT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../fixtures/fake-agent.mjs");

function nameOf(name: string) {
  const parsed = acpAgentName(name);
  if (parsed === undefined) {
    throw new Error("blank name");
  }

  return parsed;
}

function agentId(name: string) {
  return acpAgentId(nameOf(name));
}

describe("acp.json", () => {
  it("reads every server with its arguments and environment", () => {
    const read = parseAcpConfig(
      JSON.stringify({
        theme: "ignored",
        agent_servers: {
          gemini: {
            command: "gemini",
            args: ["--experimental-acp"]
          },
          custom: {
            command: "/opt/agent",
            env: {
              TOKEN: "x"
            }
          }
        }
      })
    );

    expect(read.problem).toBeUndefined();
    expect(read.servers).toEqual([
      {
        name: "gemini",
        command: "gemini",
        args: ["--experimental-acp"],
        env: {}
      },
      {
        name: "custom",
        command: "/opt/agent",
        args: [],
        env: {
          TOKEN: "x"
        }
      }
    ]);
  });

  it("reports a file that breaks the schema as no agents plus the reason", () => {
    const read = parseAcpConfig(
      JSON.stringify({
        agent_servers: {
          bad: {
            args: []
          }
        }
      })
    );

    expect(read.servers).toEqual([]);
    expect(read.problem).toContain("command");
  });

  it("reports text that is not JSON", () => {
    expect(parseAcpConfig("{").problem).toContain("not valid");
  });
});

describe("ACP agent ids", () => {
  it("round-trips the config name and is told apart from the built-in agents", () => {
    const id = agentId("gemini cli");

    expect(id).toBe("acp:gemini cli");
    expect(acpNameOf(id)).toBe("gemini cli");
    expect(parseAgentId("acp:gemini cli")).toBe(id);
    expect(parseAgentId("claude")).toBe("claude");
    expect(parseAgentId("acp:")).toBeUndefined();
    expect(parseAgentId("nonsense")).toBeUndefined();
    expect(parseAgentId("muse")).toBeUndefined();
    expect(acpNameOf("claude")).toBeUndefined();
  });
});

describe("choosing an ACP agent", () => {
  const gemini = agentId("gemini");

  it("takes a fixed one only when it is installed", () => {
    const choice = {
      kind: "fixed",
      agent: gemini
    } as const;

    expect(
      chooseAgent({
        choice,
        preferred: undefined,
        installed: [],
        installedAcp: [gemini]
      })
    ).toBe(gemini);
    expect(
      chooseAgent({
        choice,
        preferred: undefined,
        installed: ["claude"],
        installedAcp: []
      })
    ).toBeUndefined();
  });

  it("never lets Auto pick one", () => {
    const choice = { kind: "auto" } satisfies AgentChoice;

    expect(
      chooseAgent({
        choice,
        preferred: undefined,
        installed: [],
        installedAcp: [gemini]
      })
    ).toBeUndefined();
    expect(
      chooseAgent({
        choice,
        preferred: gemini,
        installed: ["codex"],
        installedAcp: [gemini]
      })
    ).toBe("codex");
  });
});

describe("AcpAgents", () => {
  function agents(command: string) {
    return createAcpAgents({
      read: () => ({
        servers: [
          {
            name: nameOf("fake"),
            command: process.execPath,
            args: [FAKE_AGENT],
            env: {}
          },
          {
            name: nameOf("missing"),
            command,
            args: [],
            env: {}
          }
        ],
        problem: undefined
      }),
      locate: located => (located === "not-installed" ? undefined : located)
    });
  }

  it("offers only the agents whose command resolves", () => {
    expect(agents("not-installed").installed()).toEqual([agentId("fake")]);
  });

  it("runs a prompt through a real process and ends with the streamed answer", async () => {
    const acp = agents("not-installed");
    const registry = createAgentRegistry({
      acp,
      detect: () => new Map()
    });
    const backend = registry.resolve({
      choice: {
        kind: "fixed",
        agent: agentId("fake")
      },
      preferred: undefined
    });
    const events: AgentEvent[] = [];
    const finished = new Promise<void>(resolve => {
      backend?.start({
        request: {
          projectRoot: process.cwd(),
          prompt: "hi",
          resumeSessionId: undefined,
          model: undefined,
          effort: undefined
        },
        onEvent(event) {
          events.push(event);

          if (event.type === "finished" || event.type === "failed") {
            resolve();
          }
        }
      });
    });
    await finished;
    registry.dispose();

    expect(events.at(-1)).toMatchObject({
      type: "finished",
      text: "from fake agent",
      sessionId: "fake-session"
    });
  });

  it("explains an agent that left the config", () => {
    const events: AgentEvent[] = [];
    agents("not-installed")
      .backend(agentId("gone"))
      .start({
        request: {
          projectRoot: process.cwd(),
          prompt: "hi",
          resumeSessionId: undefined,
          model: undefined,
          effort: undefined
        },
        onEvent: event => events.push(event)
      });

    expect(events).toMatchObject([
      {
        type: "failed",
        message: expect.stringContaining("no longer in the ACP agent list")
      }
    ]);
  });
});
