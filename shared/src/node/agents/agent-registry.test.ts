import { describe, expect, it } from "vitest";

import type { CliTool } from "@/shared/src/node/cli/cli-commands.ts";
import { CLI_TOOLS } from "@/shared/src/node/cli/cli-commands.ts";

import { chooseAgent, createAgentRegistry } from "./agent-registry.ts";
import { CACHE_LIFETIME_MS } from "./cached-read.ts";

describe("agent registry", () => {
  it("auto never picks an api agent", () => {
    expect(
      chooseAgent({
        choice: {
          kind: "auto"
        },
        preferred: undefined,
        installed: []
      })
    ).toBeUndefined();
    expect(
      chooseAgent({
        choice: {
          kind: "auto"
        },
        preferred: "anthropic-api",
        installed: []
      })
    ).toBeUndefined();
    expect(
      chooseAgent({
        choice: {
          kind: "auto"
        },
        preferred: "anthropic-api",
        installed: ["codex"]
      })
    ).toBe("codex");
    expect(
      chooseAgent({
        choice: {
          kind: "auto"
        },
        preferred: "opencode",
        installed: ["codex", "opencode"]
      })
    ).toBe("opencode");
    expect(
      chooseAgent({
        choice: {
          kind: "auto"
        },
        preferred: undefined,
        installed: ["codex", "opencode"]
      })
    ).toBe("codex");
  });

  it("an api agent is reachable when picked, a missing cli is not", () => {
    expect(
      chooseAgent({
        choice: {
          kind: "fixed",
          agent: "ollama"
        },
        preferred: undefined,
        installed: []
      })
    ).toBe("ollama");
    expect(
      chooseAgent({
        choice: {
          kind: "fixed",
          agent: "claude"
        },
        preferred: undefined,
        installed: []
      })
    ).toBeUndefined();
    expect(
      chooseAgent({
        choice: {
          kind: "fixed",
          agent: "claude"
        },
        preferred: undefined,
        installed: ["claude"]
      })
    ).toBe("claude");
  });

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
        choice: {
          kind: "auto"
        },
        preferred: "claude"
      })?.agent
    ).toBe("opencode");
    expect(
      registry.resolve({
        choice: {
          kind: "fixed",
          agent: "claude"
        },
        preferred: undefined
      })
    ).toBeUndefined();
  });
});
