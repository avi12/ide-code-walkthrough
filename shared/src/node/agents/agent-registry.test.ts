import { describe, expect, it } from "vitest";

import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import { CLI_TOOLS } from "@/shared/src/node/cli/cli-commands.ts";

import { chooseAgent, createAgentRegistry } from "./agent-registry.ts";
import { CACHE_LIFETIME_MS } from "./cached-read.ts";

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
