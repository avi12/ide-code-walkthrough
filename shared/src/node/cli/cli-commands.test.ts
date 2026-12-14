import { describe, expect, it } from "vitest";

import type { Effort } from "@/shared/src/agent-contract.ts";
import { modelId, sessionId } from "@/shared/src/walkthrough/model/brands.ts";

import type { HeadlessCliTool } from "./cli-commands.ts";
import { cliInvocation, cliParser, HEADLESS_CLI_TOOLS, pathWithoutWindowsApps } from "./cli-commands.ts";

const id = sessionId("abc");
const model = modelId("m1");
function argumentsOf({
  tool,
  options = {}
}: {
  tool: HeadlessCliTool;
  options?: Parameters<typeof cliInvocation>[0]["options"];
}) {
  return cliInvocation({
    tool,
    options
  }).arguments;
}

describe("cli commands", () => {
  it("claude runs print mode with read-only tools and resumes by id", () => {
    const fresh = argumentsOf({ tool: "claude" });
    expect(fresh.slice(0, 4)).toEqual(["-p", "--output-format", "stream-json", "--verbose"]);
    expect(fresh).toEqual(expect.arrayContaining(["--tools", "Read,Grep,Glob", "--permission-mode", "dontAsk"]));
    expect(fresh).not.toContain("--resume");
    expect(
      argumentsOf({
        tool: "claude",
        options: {
          resume: id
        }
      }).slice(-2)
    ).toEqual(["--resume", "abc"]);
  });

  it("codex execs read-only from stdin, resume is a subcommand", () => {
    const fresh = cliInvocation({ tool: "codex" });
    expect(fresh.arguments.slice(0, 2)).toEqual(["exec", "--json"]);
    expect(fresh.arguments).toContain("sandbox_mode=read-only");
    expect(fresh.arguments.at(-1)).toBe("-");
    expect(fresh.isWindowsAppsHidden).toBe(true);
    const resumed = argumentsOf({
      tool: "codex",
      options: {
        resume: id
      }
    });
    expect(resumed.slice(0, 2)).toEqual(["exec", "resume"]);
    expect(resumed.slice(-2)).toEqual(["abc", "-"]);
  });

  it("opencode denies everything but reading through its config", () => {
    const invocation = cliInvocation({
      tool: "opencode",
      options: {
        resume: id
      }
    });
    expect(invocation.arguments).toEqual(["run", "--format", "json", "--session", "abc"]);
    const config: { permission: Record<string, string> } = JSON.parse(
      invocation.environment["OPENCODE_CONFIG_CONTENT"] ?? "{}"
    );
    expect(config.permission["*"]).toBe("deny");
    expect(config.permission["edit"]).toBe("deny");
    expect(config.permission["bash"]).toBe("deny");
    expect(config.permission["read"]).toBe("allow");
  });

  it("copilot only sees view, grep and glob", () => {
    const args = argumentsOf({
      tool: "copilot",
      options: {
        resume: id
      }
    });
    expect(args).toContain("--available-tools=view,grep,glob");
    expect(args).toContain("--deny-tool=write");
    expect(args.at(-1)).toBe("--resume=abc");
  });

  it("every cli has a parser", () => {
    for (const tool of HEADLESS_CLI_TOOLS) {
      expect(
        cliParser({
          tool,
          projectRoot: "/p"
        }).parse("not json")
      ).toEqual([]);
    }
  });

  it("windows apps folders are dropped from path", () => {
    const path = "C:\\a;C:\\Users\\x\\AppData\\Local\\Microsoft\\WindowsApps;C:\\b";
    expect(
      pathWithoutWindowsApps({
        path,
        separator: ";"
      })
    ).toBe("C:\\a;C:\\b");
  });

  it("a chosen model reaches every CLI as its own flag", () => {
    const flags: Record<HeadlessCliTool, string> = {
      claude: "--model",
      codex: "-m",
      opencode: "--model",
      copilot: "--model",
      agy: "--model"
    };
    for (const tool of HEADLESS_CLI_TOOLS) {
      const flag = flags[tool];
      const args = argumentsOf({
        tool,
        options: {
          model
        }
      });
      expect(args[args.indexOf(flag) + 1], tool).toBe("m1");
      expect(argumentsOf({ tool }), tool).not.toContain(flag);
    }
  });

  it("codex puts the model before the resume id and the stdin dash", () => {
    expect(
      argumentsOf({
        tool: "codex",
        options: {
          resume: id,
          model
        }
      }).slice(-4)
    ).toEqual(["-m", "m1", "abc", "-"]);
  });

  it("effort reaches each CLI in its own form", () => {
    const effort: Effort = "high";
    function withEffort(tool: HeadlessCliTool) {
      return argumentsOf({
        tool,
        options: {
          effort
        }
      });
    }
    const claude = withEffort("claude");
    expect(claude[claude.indexOf("--effort") + 1]).toBe("high");
    expect(withEffort("codex")).toEqual(expect.arrayContaining(["-c", "model_reasoning_effort=high"]));
    expect(withEffort("opencode")).toContain("--variant");
    expect(withEffort("copilot")).toContain("--effort");
  });
});
