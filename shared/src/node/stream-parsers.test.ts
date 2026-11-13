import { describe, expect, it } from "vitest";

import { sessionId as brandSessionId } from "@/shared/src/walkthrough/brands.ts";

import {
  createClaudeParser,
  createCodexParser,
  createCopilotParser,
  createGeminiParser,
  createOpencodeParser,
  innerCommand
} from "./stream-parsers.ts";
import { fixtureLines, replay, SMOKE_ROOT, smokeActivity } from "./test-support.ts";

function sessionId(text: string) {
  const id = brandSessionId(text);
  if (id === undefined) {
    throw new Error("blank session id");
  }

  return id;
}

describe("claude parser", () => {
  const session = sessionId("119351bd-6871-4ac8-9a52-3ccd2857c39a");

  it("real stream gives session, tool progress, streamed text and the result", () => {
    const events = replay({
      parser: createClaudeParser(smokeActivity()),
      lines: fixtureLines("claude-stream.jsonl")
    });
    expect(events).toEqual([
      {
        type: "session",
        sessionId: session
      },
      {
        type: "progress",
        text: "Searching for println"
      },
      {
        type: "delta",
        text: "hi there friend"
      },
      {
        type: "finished",
        text: "hi there friend",
        sessionId: session
      }
    ]);
  });

  it("text blocks without partial messages are whole blocks", () => {
    const line =
      '{"type":"assistant","message":{"content":[{"type":"text","text":"Hello"}]},"parent_tool_use_id":null}';
    expect(createClaudeParser(smokeActivity()).parse(line)).toEqual([
      {
        kind: "text-block",
        text: "Hello"
      }
    ]);
  });

  it("read tool shows the project-relative path", () => {
    const path = `${SMOKE_ROOT.replaceAll("\\", "\\\\")}\\\\src\\\\main.kt`;
    const line = `{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Read","input":{"file_path":"${path}"}}]}}`;
    expect(createClaudeParser(smokeActivity()).parse(line)).toEqual([
      { kind: "block-end" },
      {
        kind: "progress",
        text: "Reading src/main.kt"
      }
    ]);
  });

  it("subagent lines are ignored", () => {
    const line =
      '{"type":"assistant","message":{"content":[{"type":"text","text":"x"}]},"parent_tool_use_id":"toolu_1"}';
    expect(createClaudeParser(smokeActivity()).parse(line)).toEqual([]);
  });

  it("error result fails the run", () => {
    const line = '{"type":"result","subtype":"error_during_execution","is_error":true,"result":"","session_id":"s1"}';
    expect(
      replay({
        parser: createClaudeParser(smokeActivity()),
        lines: [line]
      })
    ).toEqual([
      {
        type: "session",
        sessionId: sessionId("s1")
      },
      {
        type: "failed",
        message: "error_during_execution"
      }
    ]);
  });

  it("non-json lines are skipped", () => {
    const parser = createClaudeParser(smokeActivity());
    expect(parser.parse("Warning: something on stdout")).toEqual([]);
    expect(parser.parse("{broken")).toEqual([]);
  });
});

describe("codex parser", () => {
  const thread = sessionId("01a1c4ae-630d-7c63-b261-5563ec0a398c");

  it("real exec run gives thread id, the shell command and the answer", () => {
    const events = replay({
      parser: createCodexParser(smokeActivity()),
      lines: fixtureLines("codex-exec.jsonl")
    });
    expect(events).toEqual([
      {
        type: "session",
        sessionId: thread
      },
      {
        type: "progress",
        text: "Running Get-Content -LiteralPath 'main.kt'"
      },
      {
        type: "delta",
        text: "hi"
      },
      {
        type: "finished",
        text: "hi",
        sessionId: thread
      }
    ]);
  });

  it("real resume keeps the thread id", () => {
    const events = replay({
      parser: createCodexParser(smokeActivity()),
      lines: fixtureLines("codex-resume.jsonl")
    });
    expect(events.at(-1)).toEqual({
      type: "finished",
      text: "again",
      sessionId: thread
    });
  });

  it("only the last message is the answer", () => {
    const lines = [
      '{"type":"item.completed","item":{"type":"agent_message","text":"Let me look."}}',
      '{"type":"item.completed","item":{"type":"agent_message","text":"It works like this."}}',
      '{"type":"turn.completed"}'
    ];
    const events = replay({
      parser: createCodexParser(smokeActivity()),
      lines
    });
    expect(events.at(-1)).toEqual({
      type: "finished",
      text: "It works like this.",
      sessionId: undefined
    });
    expect(events).toContainEqual({
      type: "delta",
      text: "\n\n"
    });
  });

  it("turn failure fails, a transient error is only progress", () => {
    const lines = [
      '{"type":"error","message":"Reconnecting... 1/5"}',
      '{"type":"turn.failed","error":{"message":"usage limit reached"}}'
    ];
    expect(
      replay({
        parser: createCodexParser(smokeActivity()),
        lines
      })
    ).toEqual([
      {
        type: "progress",
        text: "Reconnecting... 1/5"
      },
      {
        type: "failed",
        message: "usage limit reached"
      }
    ]);
  });

  it("inner command is unwrapped from the shell", () => {
    expect(innerCommand("/bin/zsh -lc 'rg -n Foo'")).toBe("rg -n Foo");
    expect(innerCommand("ls")).toBe("ls");
  });
});

describe("opencode parser", () => {
  const session = sessionId("ses_e3b50f616ffedVG6huKz99f8uH");

  it("real run gives session, tool progress and the text, finished by the exit", () => {
    const events = replay({
      parser: createOpencodeParser(smokeActivity()),
      lines: fixtureLines("opencode-run.jsonl")
    });
    expect(events).toEqual([
      {
        type: "session",
        sessionId: session
      },
      {
        type: "progress",
        text: "Listing **/main.kt"
      },
      {
        type: "progress",
        text: "Reading main.kt"
      },
      {
        type: "delta",
        text: "hi"
      },
      {
        type: "finished",
        text: "hi",
        sessionId: session
      }
    ]);
  });

  it("real resume refusing to write still finishes", () => {
    const events = replay({
      parser: createOpencodeParser(smokeActivity()),
      lines: fixtureLines("opencode-resume.jsonl")
    });
    const last = events.at(-1);
    expect(last?.type).toBe("finished");
    expect(last?.type === "finished" && last.text.includes("can't create x.txt")).toBe(true);
  });

  it("error line fails the run with the provider message", () => {
    const line =
      '{"type":"error","sessionID":"ses_1","error":{"name":"APIError","data":{"message":"model not supported"}}}';
    const events = replay({
      parser: createOpencodeParser(smokeActivity()),
      lines: [line],
      end: {
        kind: "exited",
        code: 1,
        stderrTail: ""
      }
    });
    expect(events).toEqual([
      {
        type: "session",
        sessionId: sessionId("ses_1")
      },
      {
        type: "failed",
        message: "model not supported"
      }
    ]);
  });
});

describe("copilot parser", () => {
  it("real prompt run streams deltas once and takes the session id from the result", () => {
    const events = replay({
      parser: createCopilotParser(smokeActivity()),
      lines: fixtureLines("copilot-prompt.jsonl")
    });
    const session = sessionId("e2e2ccd6-53a3-4716-a5a6-26abc8afb451");
    expect(events).toEqual([
      {
        type: "progress",
        text: "Reading main.kt"
      },
      {
        type: "delta",
        text: "hi"
      },
      {
        type: "session",
        sessionId: session
      },
      {
        type: "finished",
        text: "hi",
        sessionId: session
      }
    ]);
  });

  it("unstreamed message is a whole block", () => {
    const line = '{"type":"assistant.message","data":{"messageId":"m1","content":"Hello"}}';
    expect(createCopilotParser(smokeActivity()).parse(line)).toEqual([
      {
        kind: "text-block",
        text: "Hello"
      }
    ]);
  });

  it("failing exit uses the last session error", () => {
    const lines = ['{"type":"session.error","data":{"message":"Not authenticated"}}'];
    const events = replay({
      parser: createCopilotParser(smokeActivity()),
      lines,
      end: {
        kind: "exited",
        code: 1,
        stderrTail: "x"
      }
    });
    expect(events.at(-1)).toEqual({
      type: "failed",
      message: "Not authenticated"
    });
  });
});

/** Gemini CLI is not installed here; these lines follow its documented stream-json events. */
describe("gemini parser", () => {
  it("documented stream gives session, progress, deltas and the result", () => {
    const lines = [
      '{"type":"init","timestamp":"t","session_id":"g-1","model":"gemini-2.5-pro"}',
      '{"type":"message","role":"user","content":"hi"}',
      '{"type":"tool_use","tool_name":"read_file","tool_id":"r1","parameters":{"file_path":"src/App.kt"}}',
      '{"type":"tool_result","tool_id":"r1","status":"success","output":"..."}',
      '{"type":"message","role":"assistant","content":"Hel","delta":true}',
      '{"type":"message","role":"assistant","content":"lo","delta":true}',
      '{"type":"result","status":"success","stats":{}}'
    ];
    expect(
      replay({
        parser: createGeminiParser(smokeActivity()),
        lines
      })
    ).toEqual([
      {
        type: "session",
        sessionId: sessionId("g-1")
      },
      {
        type: "progress",
        text: "Reading src/App.kt"
      },
      {
        type: "delta",
        text: "Hel"
      },
      {
        type: "delta",
        text: "lo"
      },
      {
        type: "finished",
        text: "Hello",
        sessionId: sessionId("g-1")
      }
    ]);
  });

  it("error result fails", () => {
    const line = '{"type":"result","status":"error","error":{"type":"FatalError","message":"quota"}}';
    expect(
      replay({
        parser: createGeminiParser(smokeActivity()),
        lines: [line]
      })
    ).toEqual([
      {
        type: "failed",
        message: "quota"
      }
    ]);
  });
});
