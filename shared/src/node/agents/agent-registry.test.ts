import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import type { AcpAgentName } from "@/shared/src/agent-contract.ts";
import { brand } from "@/shared/src/brand.ts";
import { createAcpAgents } from "@/shared/src/node/acp/agents/acp-agents.ts";
import type { AcpServer } from "@/shared/src/node/acp/wire/acp-config.ts";
import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import { CLI_TOOLS } from "@/shared/src/node/cli/cli-commands.ts";

import { chooseAgent, createAgentRegistry } from "./agent-registry.ts";
import { CACHE_LIFETIME_MS } from "./cached-read.ts";
import type { WantedPrograms } from "./program-watch.ts";

function acpServer(command: string) {
  return {
    name: brand<AcpAgentName>(command),
    command,
    args: [],
    env: {}
  } satisfies AcpServer;
}

/** A registry whose tools, ACP agents and watch are the test's, followed from the start. */
function followed() {
  const tools = new Map<CliTool, string>([["codex", "/bin/codex"]]);
  const servers: AcpServer[] = [acpServer("gemini")];
  const armed: WantedPrograms[] = [];
  const stopWatch = vi.fn();
  const onChange = vi.fn();
  let touch: (() => void) | undefined;
  const registry = createAgentRegistry({
    detect: () => new Map(tools),
    acp: createAcpAgents({
      read: () => ({
        servers: [...servers],
        problem: undefined
      }),
      commandLocator: () => command => (command === "missing" ? undefined : command)
    }),
    watcher({ onTouched }) {
      touch = onTouched;
      return {
        arm(wanted) {
          armed.push(wanted);
          return Promise.resolve();
        },
        stop: stopWatch
      };
    }
  });
  return {
    registry,
    tools,
    servers,
    armed,
    stopWatch,
    onChange,
    /** The watch says that something changed. */
    touch: () => touch?.(),
    ...registry.watch(onChange)
  };
}

describe("agent registry", () => {
  it.each([
    [[], undefined],
    [["codex", "opencode"], "codex"]
  ] as const)("auto takes the first installed cli and never an api agent: %j installed", (installed, chosen) => {
    const agent = chooseAgent({
      choice: {
        kind: "auto"
      },
      installed
    });
    expect(agent).toBe(chosen);
  });

  it.each([
    ["ollama", [], "ollama"],
    ["claude", [], undefined],
    ["claude", ["claude"], "claude"]
  ] as const)(
    "an api agent is reachable when picked, a missing cli is not: %s, %j installed",
    (picked, installed, chosen) => {
      const agent = chooseAgent({
        choice: {
          kind: "fixed",
          agent: picked
        },
        installed
      });
      expect(agent).toBe(chosen);
    }
  );

  it("every cli tool is an agent id with its own backend", () => {
    const registry = createAgentRegistry({ detect: () => new Map() });
    for (const tool of CLI_TOOLS) {
      expect(registry.backend(tool)?.agent).toBe(tool);
    }
    expect(registry.backend("ollama")).toBeUndefined();
  });

  it("detection is cached for 30 seconds and refresh forgets it", () => {
    let clock = 0;
    let detections = 0;
    const registry = createAgentRegistry({
      now: () => clock,
      detect() {
        detections += 1;
        return new Map<CliTool, string>([["codex", "/bin/codex"]]);
      }
    });
    expect(registry.installed()).toEqual(["codex"]);
    clock = CACHE_LIFETIME_MS - 1;
    registry.installed();
    expect(detections).toBe(1);
    clock = CACHE_LIFETIME_MS;
    registry.installed();
    expect(detections).toBe(2);
    registry.refresh();
    registry.installed();
    expect(detections).toBe(3);
  });

  it("tells once of a tool that came, moved or went, and never of a look that finds the same", async () => {
    const { registry, tools, onChange, look } = followed();
    await look();
    await look();
    expect(onChange).not.toHaveBeenCalled();

    tools.set("copilot", "/bin/copilot");
    await look();
    await look();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(registry.installed()).toEqual(["codex", "copilot"]);

    tools.set("codex", "/other/codex");
    await look();
    expect(onChange).toHaveBeenCalledTimes(2);

    tools.delete("codex");
    await look();
    expect(onChange).toHaveBeenCalledTimes(3);
    expect(registry.installed()).toEqual(["copilot"]);
  });

  it("tells of an ACP agent that is listed or taken out, but not of one whose command is missing", async () => {
    const { registry, servers, onChange, look } = followed();
    servers.push(acpServer("missing"));
    await look();
    expect(onChange).not.toHaveBeenCalled();

    servers.push(acpServer("goose"));
    await look();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(registry.installedAcp()).toHaveLength(2);

    servers.splice(-1, 1, {
      ...acpServer("goose"),
      args: ["acp"]
    });
    await look();
    expect(onChange).toHaveBeenCalledTimes(2);

    servers.splice(0);
    await look();
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("goes on looking after a look that failed", async () => {
    const { servers, onChange, look } = followed();
    await look();
    const unreadable = vi.spyOn(servers, Symbol.iterator).mockImplementationOnce(() => {
      throw new Error("unreadable");
    });
    const warn = vi.spyOn(console, "warn").mockReturnValue();
    await look();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
    unreadable.mockRestore();

    servers.push(acpServer("goose"));
    await look();
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("tells of a tool that is back, when somebody asked while it was gone", async () => {
    const { registry, tools, onChange, look } = followed();
    await look();

    tools.clear();
    registry.refresh();
    expect(registry.installed()).toEqual([]);
    tools.set("codex", "/bin/codex");
    await look();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(registry.installed()).toEqual(["codex"]);
  });

  it("looks when the watch says something changed", async () => {
    const { tools, onChange, look, touch } = followed();
    await look();

    tools.set("claude", "/bin/claude");
    touch();

    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
  });

  it("watches for every tool there is, and for the ACP agents' commands as they are listed now", async () => {
    const { servers, armed, look } = followed();
    servers.push(acpServer("npx.cmd"), acpServer("/opt/goose/goose"));
    await look();

    const wanted = armed.at(-1);
    expect(wanted?.programs).toEqual([...CLI_TOOLS, "gemini", "npx"]);
    expect(wanted?.files).toContain(path.resolve("/opt/goose/goose"));
    expect(wanted?.files.some(file => file.endsWith("acp.json"))).toBe(true);
  });

  it("tells nothing once stopped", async () => {
    const { tools, onChange, look, stop, stopWatch } = followed();
    await look();
    stop();

    tools.clear();
    await look();

    expect(onChange).not.toHaveBeenCalled();
    expect(stopWatch).toHaveBeenCalledOnce();
  });

  it("resolve returns the chosen backend or nothing", () => {
    const registry = createAgentRegistry({ detect: () => new Map<CliTool, string>([["opencode", "/bin/opencode"]]) });
    expect(
      registry.resolve({
        kind: "auto"
      })?.agent
    ).toBe("opencode");
    expect(
      registry.resolve({
        kind: "fixed",
        agent: "claude"
      })
    ).toBeUndefined();
  });
});
