import { describe, expect, it } from "vitest";

import { AgentRegistry, CACHE_LIFETIME_MS, chooseAgent } from "./agent-registry.ts";
import type { CliTool } from "./cli-commands.ts";
import { CLI_TOOLS } from "./cli-commands.ts";

describe("agent registry", () => {
  it("auto never picks an api agent", () => {
    expect(chooseAgent({ kind: "auto" }, undefined, [])).toBeUndefined();
    expect(chooseAgent({ kind: "auto" }, "anthropic-api", [])).toBeUndefined();
    expect(chooseAgent({ kind: "auto" }, "anthropic-api", ["codex"])).toBe("codex");
    expect(chooseAgent({ kind: "auto" }, "gemini", ["codex", "gemini"])).toBe("gemini");
    expect(chooseAgent({ kind: "auto" }, undefined, ["codex", "gemini"])).toBe("codex");
  });

  it("an api agent is reachable when picked, a missing cli is not", () => {
    expect(
      chooseAgent(
        {
          kind: "fixed",
          agent: "ollama"
        },
        undefined,
        []
      )
    ).toBe("ollama");
    expect(
      chooseAgent(
        {
          kind: "fixed",
          agent: "claude"
        },
        undefined,
        []
      )
    ).toBeUndefined();
    expect(
      chooseAgent(
        {
          kind: "fixed",
          agent: "claude"
        },
        undefined,
        ["claude"]
      )
    ).toBe("claude");
  });

  it("every cli tool is an agent id with its own backend", () => {
    const registry = new AgentRegistry({ detect: () => new Map() });
    for (const tool of CLI_TOOLS) {
      expect(registry.backend(tool)?.agent).toBe(tool);
    }
    expect(registry.backend("ollama")).toBeUndefined();
  });

  it("detection is cached for 30 seconds and refresh forgets it", () => {
    let clock = 0;
    let detections = 0;
    const registry = new AgentRegistry({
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
    const registry = new AgentRegistry({ detect: () => new Map<CliTool, string>([["gemini", "/bin/gemini"]]) });
    expect(registry.resolve({ kind: "auto" }, "claude")?.agent).toBe("gemini");
    expect(
      registry.resolve(
        {
          kind: "fixed",
          agent: "claude"
        },
        undefined
      )
    ).toBeUndefined();
  });
});
