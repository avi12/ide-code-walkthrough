import path from "node:path";

import { describe, expect, it } from "vitest";

import type { AgentEvent } from "@/shared/src/agent-contract.ts";
import { childEnvironment, createStderrTail } from "@/shared/src/node/agents/agent-process.ts";

import { createCliBackend } from "./cli-agent-backend.ts";

describe("cli agent backend", () => {
  it("a missing executable is one launch failure, never a hang", async () => {
    const missing = path.join(process.cwd(), "definitely-not-installed-cli");
    const backend = createCliBackend({
      tool: "claude",
      executable: () => missing
    });
    const events = await new Promise<readonly AgentEvent[]>(resolve => {
      const seen: AgentEvent[] = [];
      backend.start({
        request: {
          projectRoot: process.cwd(),
          prompt: "hi",
          resumeSessionId: undefined,
          model: undefined,
          effort: undefined
        },
        onEvent(event) {
          seen.push(event);

          if (event.type === "failed" || event.type === "finished") {
            resolve(seen);
          }
        }
      });
    });
    expect(events).toHaveLength(1);
    expect(events[0]?.type).toBe("failed");
    expect(events[0]?.type === "failed" && events[0].message.startsWith("Could not start Claude Code")).toBe(true);
  });

  it("stderr keeps only the tail, without color codes", () => {
    const tail = createStderrTail();
    tail.append(`${String.fromCharCode(27)}[31mred${String.fromCharCode(27)}[0m\n`);
    expect(tail.text()).toBe("red\n");
    tail.append("x".repeat(5000));
    expect(tail.text()).toHaveLength(4000);
  });

  const allPaths = String.raw`C:\a;C:\Users\x\AppData\Local\Microsoft\WindowsApps;C:\b`;

  it.each([
    ["the CLI that needs it on Windows", true, true, String.raw`C:\a;C:\b`],
    ["no other CLI", false, true, allPaths],
    ["no CLI on another system", true, false, allPaths]
  ])("the WindowsApps folder is dropped from PATH for %s", (_name, isWindowsAppsHidden, isWindows, paths) => {
    const environment = childEnvironment({
      parent: {
        Path: allPaths
      },
      extra: {
        NO_COLOR: "1"
      },
      isWindowsAppsHidden,
      isWindows
    });
    expect(environment["Path"]).toBe(paths);
    expect(environment["NO_COLOR"]).toBe("1");
  });
});
