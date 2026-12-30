import { describe, expect, it } from "vitest";

import { claudeProjectName, isPadeExecutable, isSamePath } from "@/shared/src/node/pade/detection/paths.ts";
import type { AgentStores } from "@/shared/src/node/pade/types.ts";

import { isClaudeProjectOf, ownerOf, parseCodexRollout, parseCopilotWorkspaceCwd, parseModelState } from "./records.ts";

describe("paths", () => {
  it("two spellings of one Windows folder are the same", () => {
    expect(
      isSamePath({
        left: "C:\\Repositories\\Me\\pade\\",
        right: "c:/repositories/me/pade",
        isCaseInsensitive: true
      })
    ).toBe(true);
  });

  it("case matters where the file system keeps it", () => {
    expect(
      isSamePath({
        left: "/home/me/Pade",
        right: "/home/me/pade",
        isCaseInsensitive: false
      })
    ).toBe(false);
  });

  it("a project folder name replaces every non alphanumeric unit", () => {
    expect(claudeProjectName("C:\\repositories\\me\\ide-code-walkthrough")).toBe(
      "C--repositories-me-ide-code-walkthrough"
    );
  });

  it("a character outside the basic plane becomes one dash per UTF-16 unit", () => {
    expect(claudeProjectName("C:\\\u00e9\u{1F600}")).toBe("C-----");
  });

  it("a long project folder name is cut and suffixed with Claude's hash", () => {
    const path = `C:\\${"a".repeat(205)}\\\u00e9\u{1F600}`;

    expect(claudeProjectName(path)).toBe(`C--${"a".repeat(197)}-tjwkj8`);
  });

  it("PADE's executables are recognized and others are not", () => {
    const padeNames = ["pade.exe", "PADE-0.0.3.exe", "pade-pty-host-d442519e10aa0a5a.exe", "pade"];
    const otherNames = ["webstorm64.exe", "padel.exe", "pade-hook-sink.exe", "cmd.exe"];

    expect(padeNames.every(isPadeExecutable)).toBe(true);
    expect(otherNames.some(isPadeExecutable)).toBe(false);
  });
});

describe("records", () => {
  const stores: AgentStores = {
    claudeProjects: "C:\\Users\\me\\.claude\\projects",
    codexSessions: "C:\\Users\\me\\.codex\\sessions",
    isCaseInsensitive: true
  };

  it("a hook sink state file yields the model and effort the session answers with", () => {
    expect(parseModelState('{"transcript":"t","model":"claude-sonnet-5-5","effort":"low"}')?.active).toEqual({
      model: "claude-sonnet-5-5",
      effort: "low"
    });
    expect(parseModelState('{"transcript":"t"}')?.active).toBeUndefined();
  });

  it("a hook sink state file yields its transcript and agent session", () => {
    const text = JSON.stringify({
      model: "claude-opus-5-5",
      modelAt: 1794300102495,
      effort: "medium",
      effortAt: 1794301098786,
      transcript: "C:\\Users\\me\\.claude\\projects\\C--repositories-me-pade\\c71f.jsonl",
      agentSession: "c71f"
    });

    const state = parseModelState(text);

    expect(state?.transcript).toBe("C:\\Users\\me\\.claude\\projects\\C--repositories-me-pade\\c71f.jsonl");
    expect(state?.agentSession).toBe("c71f");
  });

  it("an early state file has no transcript yet", () => {
    expect(
      parseModelState('{"model":"claude-opus-5","modelAt":1,"effort":null,"effortAt":0}')?.transcript
    ).toBeUndefined();
  });

  it("garbage is no state", () => {
    expect(parseModelState("{not json")).toBeUndefined();
  });

  it("a Claude transcript names its project folder", () => {
    const owner = ownerOf({
      transcript: "C:\\Users\\me\\.claude\\projects\\C--repositories-me-pade\\x.jsonl",
      stores
    });

    expect(owner?.kind).toBe("claude");
    const projectName = owner?.kind === "claude" ? owner.projectName : "";
    expect(
      isClaudeProjectOf({
        projectName,
        projectRoot: "C:\\repositories\\me\\pade"
      })
    ).toBe(true);
    expect(
      isClaudeProjectOf({
        projectName,
        projectRoot: "C:\\repositories\\me\\pade\\src-tauri"
      })
    ).toBe(false);
  });

  it.each([
    ["C:\\Users\\me\\.codex\\sessions\\2026\\11\\10\\rollout-2026-11-10T11-00-46-01a1.jsonl", { kind: "codex" }],
    ["C:\\temp\\x.jsonl", undefined],
    ["C:\\Users\\me\\.claude\\projects\\x.jsonl", undefined]
  ])("a Codex rollout and a stray file are told apart: %s", (transcript, owner) => {
    expect(
      ownerOf({
        transcript,
        stores
      })
    ).toEqual(owner);
  });

  it("an interactive Codex rollout yields its id and cwd", () => {
    const line = JSON.stringify({
      timestamp: "2026-11-10T09:00:47Z",
      type: "session_meta",
      payload: {
        session_id: "01a1",
        id: "01a1",
        cwd: "C:\\repositories\\me\\pade",
        source: "cli",
        base_instructions: {
          text: "long"
        }
      }
    });

    expect(parseCodexRollout(line)).toEqual({
      sessionId: "01a1",
      cwd: "C:\\repositories\\me\\pade",
      isInteractive: true
    });
  });

  it("a codex exec oneshot is not interactive", () => {
    const line = '{"type":"session_meta","payload":{"id":"9","cwd":"C:\\\\x","source":"exec"}}';

    expect(parseCodexRollout(line)?.isInteractive).toBe(false);
  });

  it("a Copilot workspace yields its cwd", () => {
    const yaml = 'id: 06c3\ncwd: "C:\\repositories\\me\\pade"\nsummary: |-\n  Fix it\n';

    expect(parseCopilotWorkspaceCwd(yaml)).toBe("C:\\repositories\\me\\pade");
  });
});
