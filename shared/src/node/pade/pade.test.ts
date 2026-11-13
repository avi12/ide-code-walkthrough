import { describe, expect, it } from "vitest";

import type { AgentId } from "@/shared/src/agent-contract.ts";
import { sessionId } from "@/shared/src/walkthrough/brands.ts";

import { LineSplitter, prepareReply, runExchange } from "./bridge-exchange.ts";
import type { BridgeConnection } from "./bridge-exchange.ts";
import {
  FAILURE_DESCRIPTIONS,
  helloLine,
  isBridgeEndpoint,
  isWithinSizeLimit,
  MAXIMUM_LINE_BYTES,
  MAXIMUM_TEXT_BYTES,
  parseBridgeFile,
  parseGreeting,
  parseSubmitReply,
  sanitize,
  submitLine
} from "./bridge-protocol.ts";
import { PadeDetector } from "./detection.ts";
import type { PadeFileSystem, PadeProcessView } from "./detection.ts";
import { decideLink, RECORD_RETENTION_MS } from "./link-decision.ts";
import { claudeProjectName, isPadeExecutable, isSamePath } from "./paths.ts";
import { hasPadeAncestor, isPadeAlive, isPadeRunning, parseCsvTable, parsePsTable } from "./processes.ts";
import { isClaudeProjectOf, ownerOf, parseCodexRollout, parseCopilotWorkspaceCwd, parseModelState } from "./records.ts";
import { epochMillis, padeEndpoint, padeSessionId, PadeToken } from "./types.ts";
import type {
  AgentStores,
  BridgeCandidate,
  BridgeLink,
  DetectionFacts,
  EpochMillis,
  PadeSessionRecord
} from "./types.ts";

function id(text: string) {
  const value = sessionId(text);
  if (value === undefined) {
    throw new Error("blank id");
  }

  return value;
}
const HOUR = 3_600_000;
const MINUTE = 60_000;
const DAY = 24 * HOUR;
const now = epochMillis(Date.parse("2026-11-10T12:00:00Z"));
function ago(age: number) {
  return epochMillis(now - age);
}

describe("link decision", () => {
  const nothing: DetectionFacts = {
    bridges: [],
    conversationFromEnvironment: undefined,
    launchEvidence: new Set(),
    isPadeRunning: false,
    records: [],
    now
  };
  function bridge({
    session,
    updatedAt,
    isWriterAlive
  }: {
    session: string;
    updatedAt: EpochMillis;
    isWriterAlive: boolean;
  }) {
    return {
      file: {
        projectRoot: "C:\\repositories\\avi\\pade",
        endpoint: padeEndpoint(`\\\\.\\pipe\\pade-ide-bridge-${session}`),
        token: new PadeToken("token"),
        processId: 1,
        session: padeSessionId(session),
        agent: "codex",
        conversationId: id(`conversation-${session}`),
        updatedAt
      },
      isWriterAlive
    } satisfies BridgeCandidate;
  }
  function record({ name, age, agent = "claude" }: { name: string; age: number; agent?: AgentId }) {
    return {
      conversationId: id(name),
      agent,
      lastActive: ago(age)
    } satisfies PadeSessionRecord;
  }

  it("nothing tying the project to PADE is no link", () => {
    expect(decideLink(nothing)).toBeUndefined();
  });

  it("old records alone are no link", () => {
    expect(
      decideLink({
        ...nothing,
        records: [
          record({
            name: "a",
            age: 5 * MINUTE
          })
        ]
      })
    ).toBeUndefined();
  });

  it("the newest live bridge wins over everything", () => {
    const link = decideLink({
      ...nothing,
      bridges: [
        bridge({
          session: "old",
          updatedAt: ago(2 * HOUR),
          isWriterAlive: true
        }),
        bridge({
          session: "new",
          updatedAt: ago(MINUTE),
          isWriterAlive: true
        }),
        bridge({
          session: "dead",
          updatedAt: now,
          isWriterAlive: false
        })
      ],
      conversationFromEnvironment: id("a"),
      records: [
        record({
          name: "a",
          age: MINUTE
        })
      ]
    });

    expect(link?.kind === "bridge" && link.padeSessionId).toBe("new");
  });

  it("the agent terminal the editor started from is resumed", () => {
    const link = decideLink({
      ...nothing,
      conversationFromEnvironment: id("a"),
      launchEvidence: new Set(["agentTerminalEnvironment"]),
      records: [
        record({
          name: "a",
          age: 3 * DAY
        }),
        record({
          name: "b",
          age: MINUTE
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "a",
      agent: "claude"
    });
  });

  it("an agent terminal of another project falls back to this project's newest record", () => {
    const link = decideLink({
      ...nothing,
      conversationFromEnvironment: id("elsewhere"),
      launchEvidence: new Set(["agentTerminalEnvironment"]),
      records: [
        record({
          name: "b",
          age: 2 * DAY
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "b",
      agent: "claude"
    });
  });

  it("a bridge whose PADE quit resumes its conversation", () => {
    const link = decideLink({
      ...nothing,
      bridges: [
        bridge({
          session: "dead",
          updatedAt: ago(HOUR),
          isWriterAlive: false
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "conversation-dead",
      agent: "codex"
    });
  });

  it("a bridge past retention is ignored", () => {
    const tooOld = ago(RECORD_RETENTION_MS + MINUTE);

    expect(
      decideLink({
        ...nothing,
        bridges: [
          bridge({
            session: "dead",
            updatedAt: tooOld,
            isWriterAlive: false
          })
        ]
      })
    ).toBeUndefined();
  });

  it("a PADE launched editor resumes the newest record within retention", () => {
    const link = decideLink({
      ...nothing,
      launchEvidence: new Set(["padeAppEnvironment"]),
      records: [
        record({
          name: "older",
          age: 3 * DAY
        }),
        record({
          name: "newer",
          age: DAY,
          agent: "codex"
        }),
        record({
          name: "expired",
          age: 15 * DAY
        })
      ]
    });

    expect(link).toEqual({
      kind: "resume",
      conversationId: "newer",
      agent: "codex"
    });
  });

  it("a running PADE alone needs recent activity", () => {
    const recent = decideLink({
      ...nothing,
      isPadeRunning: true,
      records: [
        record({
          name: "a",
          age: HOUR
        })
      ]
    });
    const stale = decideLink({
      ...nothing,
      isPadeRunning: true,
      records: [
        record({
          name: "a",
          age: 9 * HOUR
        })
      ]
    });

    expect(recent).toEqual({
      kind: "resume",
      conversationId: "a",
      agent: "claude"
    });
    expect(stale).toBeUndefined();
  });
});

describe("paths", () => {
  it("two spellings of one Windows folder are the same", () => {
    expect(
      isSamePath({
        left: "C:\\Repositories\\Avi\\pade\\",
        right: "c:/repositories/avi/pade",
        isCaseInsensitive: true
      })
    ).toBe(true);
  });

  it("case matters where the file system keeps it", () => {
    expect(
      isSamePath({
        left: "/home/avi/Pade",
        right: "/home/avi/pade",
        isCaseInsensitive: false
      })
    ).toBe(false);
  });

  it("a project folder name replaces every non alphanumeric unit", () => {
    expect(claudeProjectName("C:\\repositories\\avi\\ide-code-walkthrough")).toBe(
      "C--repositories-avi-ide-code-walkthrough"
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
    claudeProjects: "C:\\Users\\Avi\\.claude\\projects",
    codexSessions: "C:\\Users\\Avi\\.codex\\sessions",
    isCaseInsensitive: true
  };

  it("a hook sink state file yields its transcript and agent session", () => {
    const text = JSON.stringify({
      model: "claude-opus-5-5",
      modelAt: 1794300102495,
      effort: "medium",
      effortAt: 1794301098786,
      transcript: "C:\\Users\\Avi\\.claude\\projects\\C--repositories-avi-pade\\c71f.jsonl",
      agentSession: "c71f"
    });

    const state = parseModelState(text);

    expect(state?.transcript).toBe("C:\\Users\\Avi\\.claude\\projects\\C--repositories-avi-pade\\c71f.jsonl");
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
      transcript: "C:\\Users\\Avi\\.claude\\projects\\C--repositories-avi-pade\\x.jsonl",
      stores
    });

    expect(owner.kind).toBe("claude");
    const projectName = owner.kind === "claude" ? owner.projectName : "";
    expect(
      isClaudeProjectOf({
        projectName,
        projectRoot: "C:\\repositories\\avi\\pade"
      })
    ).toBe(true);
    expect(
      isClaudeProjectOf({
        projectName,
        projectRoot: "C:\\repositories\\avi\\pade\\src-tauri"
      })
    ).toBe(false);
  });

  it("a Codex rollout and a stray file are told apart", () => {
    const rollout = "C:\\Users\\Avi\\.codex\\sessions\\2026\\11\\10\\rollout-2026-11-10T11-00-46-01a1.jsonl";

    expect(
      ownerOf({
        transcript: rollout,
        stores
      })
    ).toEqual({ kind: "codex" });
    expect(
      ownerOf({
        transcript: "C:\\temp\\x.jsonl",
        stores
      })
    ).toEqual({ kind: "unknown" });
    expect(
      ownerOf({
        transcript: "C:\\Users\\Avi\\.claude\\projects\\x.jsonl",
        stores
      })
    ).toEqual({ kind: "unknown" });
  });

  it("an interactive Codex rollout yields its id and cwd", () => {
    const line = JSON.stringify({
      timestamp: "2026-11-10T09:00:47Z",
      type: "session_meta",
      payload: {
        session_id: "01a1",
        id: "01a1",
        cwd: "C:\\repositories\\avi\\pade",
        source: "cli",
        base_instructions: {
          text: "long"
        }
      }
    });

    expect(parseCodexRollout(line)).toEqual({
      sessionId: "01a1",
      cwd: "C:\\repositories\\avi\\pade",
      isInteractive: true
    });
  });

  it("a codex exec oneshot is not interactive", () => {
    const line = '{"type":"session_meta","payload":{"id":"9","cwd":"C:\\\\x","source":"exec"}}';

    expect(parseCodexRollout(line)?.isInteractive).toBe(false);
  });

  it("a Copilot workspace yields its cwd", () => {
    const yaml = 'id: 06c3\ncwd: "C:\\repositories\\avi\\pade"\nsummary: |-\n  Fix it\n';

    expect(parseCopilotWorkspaceCwd(yaml)).toBe("C:\\repositories\\avi\\pade");
  });
});

describe("bridge protocol", () => {
  const bridgeFile = JSON.stringify({
    protocolVersion: 1,
    projectRoot: "C:\\repositories\\avi\\pade",
    endpoint: "\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",
    token: "d5bf6f1358c4495695e08c8a451dd9db",
    processId: 33200,
    session: {
      id: "pane-7",
      agent: "claude",
      conversationId: "c71f16c2"
    },
    updatedAt: 1794300102495
  });

  it("hello carries the version and token on one line", () => {
    const text = helloLine(new PadeToken("secret"));

    expect(text.endsWith("\n") && text.split("\n").length === 2).toBe(true);
    expect(JSON.parse(text)).toEqual({
      type: "hello",
      protocolVersion: 1,
      token: "secret"
    });
  });

  it("a submit escapes the newlines of its text", () => {
    const text = submitLine({
      requestId: 3,
      session: padeSessionId("pane-7"),
      text: "a\nb"
    });

    expect(text.split("\n")).toHaveLength(2);
    expect(JSON.parse(text)).toEqual({
      type: "submit",
      requestId: 3,
      sessionId: "pane-7",
      text: "a\nb"
    });
  });

  it("greetings parse into their kinds", () => {
    expect(parseGreeting('{"type":"welcome","protocolVersion":1}')).toEqual({ kind: "welcome" });
    expect(parseGreeting('{"type":"versionMismatch","protocolVersion":2}')).toEqual({
      kind: "versionMismatch",
      protocolVersion: 2
    });
    expect(parseGreeting('{"type":"welcome","protocolVersion":2}')).toEqual({ kind: "unreadable" });
    expect(parseGreeting("busy")).toEqual({ kind: "unreadable" });
  });

  it("submit replies map to outcomes", () => {
    expect(
      parseSubmitReply({
        text: '{"type":"delivered","requestId":4}',
        requestId: 4
      })
    ).toEqual({ kind: "delivered" });
    expect(
      parseSubmitReply({
        text: '{"type":"sessionGone","requestId":4}',
        requestId: 4
      })
    ).toEqual({ kind: "sessionGone" });
    expect(
      parseSubmitReply({
        text: '{"type":"failed","requestId":4,"reason":"tooLarge"}',
        requestId: 4
      })
    ).toEqual({
      kind: "failed",
      message: FAILURE_DESCRIPTIONS.tooLarge
    });
  });

  it("a reply to another request is a failure", () => {
    expect(
      parseSubmitReply({
        text: '{"type":"delivered","requestId":5}',
        requestId: 4
      }).kind
    ).toBe("failed");
  });

  it("sanitizing keeps newlines and tabs and drops control characters", () => {
    expect(sanitize("  first\r\nsecond\rthird\tcolumn\u001b[201~\u0007  ")).toBe("first\nsecond\nthird\tcolumn[201~");
  });

  it("the size limit counts UTF-8 bytes", () => {
    expect(isWithinSizeLimit("a".repeat(MAXIMUM_TEXT_BYTES))).toBe(true);
    expect(isWithinSizeLimit("\u05d0".repeat(MAXIMUM_TEXT_BYTES / 2 + 1))).toBe(false);
  });

  it("a discovery file parses whole", () => {
    const file = parseBridgeFile(bridgeFile);

    expect(file).toMatchObject({
      projectRoot: "C:\\repositories\\avi\\pade",
      endpoint: "\\\\.\\pipe\\pade-ide-bridge-4d9d378c35b9499685d347f54efffcda",
      processId: 33200,
      session: "pane-7",
      agent: "claude",
      conversationId: "c71f16c2",
      updatedAt: 1794300102495
    });
    expect(file?.token.reveal()).toBe("d5bf6f1358c4495695e08c8a451dd9db");
  });

  it("the token never appears in a printed or serialized file", () => {
    const file = parseBridgeFile(bridgeFile);

    expect(JSON.stringify(file)).not.toContain("d5bf6f1358c4495695e08c8a451dd9db");
    expect(String(file?.token)).toBe("PadeToken(***)");
  });

  it("a discovery file of another version or missing its session is ignored", () => {
    expect(parseBridgeFile(bridgeFile.replace('"protocolVersion":1', '"protocolVersion":2'))).toBeUndefined();
    expect(parseBridgeFile(bridgeFile.replace('"id":"pane-7",', ""))).toBeUndefined();
  });

  it("an agent PADE knows but the extension does not stays unknown", () => {
    expect(parseBridgeFile(bridgeFile.replace('"agent":"claude"', '"agent":"grok"'))?.agent).toBeUndefined();
  });

  it("only PADE's own pipe names are endpoints", () => {
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-4d9d378c"),
        isWindows: true
      })
    ).toBe(true);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-pty-host-4d9d"),
        isWindows: true
      })
    ).toBe(false);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-..\\x"),
        isWindows: true
      })
    ).toBe(false);
    expect(
      isBridgeEndpoint({
        endpoint: padeEndpoint("/home/avi/.pade/ide-bridge/b.sock"),
        isWindows: false
      })
    ).toBe(true);
  });
});

describe("bridge exchange", () => {
  const link: BridgeLink = {
    kind: "bridge",
    endpoint: padeEndpoint("\\\\.\\pipe\\pade-ide-bridge-1"),
    token: new PadeToken("secret"),
    padeSessionId: padeSessionId("pane-7"),
    agent: undefined
  };

  async function exchange(server: string) {
    const incoming = server
      .split("\n")
      .filter(text => text !== "")
      .map(text => text.replace(/\r$/, ""));
    const sent: string[] = [];
    const connection: BridgeConnection = {
      write(text) {
        sent.push(text);
        return Promise.resolve();
      },
      readLine: () => Promise.resolve(incoming.shift())
    };
    return {
      outcome: await runExchange({
        connection,
        link,
        text: "why?",
        requestId: 9
      }),
      sent
    };
  }

  it("a welcomed submit is delivered", async () => {
    const { outcome, sent } = await exchange(
      '{"type":"welcome","protocolVersion":1}\n{"type":"delivered","requestId":9}\n'
    );

    expect(outcome).toEqual({ kind: "delivered" });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toContain('"sessionId":"pane-7"');
  });

  it("a closed connection after hello means the token was refused", async () => {
    const { outcome, sent } = await exchange("");

    expect(outcome).toEqual({
      kind: "failed",
      message: "PADE refused the bridge token"
    });
    expect(sent.join("")).not.toContain("submit");
  });

  it("a version mismatch never submits", async () => {
    const { outcome, sent } = await exchange('{"type":"versionMismatch","protocolVersion":2}\n');

    expect(outcome.kind).toBe("failed");
    expect(sent.join("")).not.toContain("submit");
  });

  it("a gone session is reported", async () => {
    const { outcome } = await exchange(
      '{"type":"welcome","protocolVersion":1}\r\n{"type":"sessionGone","requestId":9}\n'
    );

    expect(outcome).toEqual({ kind: "sessionGone" });
  });

  it("an endless line is cut off", () => {
    expect(() => new LineSplitter().push(Buffer.alloc(MAXIMUM_LINE_BYTES + 1, "a"))).toThrow();
  });

  it("lines split across chunks come out whole, without their carriage return", () => {
    const splitter = new LineSplitter();

    expect(splitter.push(Buffer.from('{"a":'))).toEqual([]);
    expect(splitter.push(Buffer.from("1}\r\n{}\n"))).toEqual(['{"a":1}', "{}"]);
  });

  it("an empty or oversize reply is refused before connecting", () => {
    expect(
      prepareReply({
        link,
        text: " \u0007 ",
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link,
        text: "a".repeat(MAXIMUM_TEXT_BYTES + 1),
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link: {
          ...link,
          endpoint: padeEndpoint("\\\\.\\pipe\\other")
        },
        text: "hi",
        isWindows: true
      }).kind
    ).toBe("refused");
    expect(
      prepareReply({
        link,
        text: "hi\r\n",
        isWindows: true
      })
    ).toEqual({
      kind: "ready",
      text: "hi"
    });
  });
});

describe("processes", () => {
  const csv = [
    '"ProcessId","ParentProcessId","Name"',
    '"4","0","System"',
    '"10","4","pade.exe"',
    '"20","10","cmd.exe"',
    '"30","20","Code.exe"'
  ].join("\r\n");

  it("a PADE executable is found among the ancestors", () => {
    const table = parseCsvTable(csv);

    expect(
      hasPadeAncestor({
        table,
        pid: 30
      })
    ).toBe(true);
    expect(
      hasPadeAncestor({
        table,
        pid: 10
      })
    ).toBe(false);
    expect(isPadeRunning(table)).toBe(true);
    expect(
      isPadeAlive({
        table,
        pid: 10
      })
    ).toBe(true);
    expect(
      isPadeAlive({
        table,
        pid: 20
      })
    ).toBe(false);
    expect(
      isPadeAlive({
        table,
        pid: 99
      })
    ).toBe(false);
  });

  it("ps output parses", () => {
    const table = parsePsTable("  1     0 init\n 50     1 /opt/pade/pade\n");

    expect(
      isPadeAlive({
        table,
        pid: 50
      })
    ).toBe(true);
  });
});

describe("detector", () => {
  const files = new Map<string, string>();
  const fakeFiles: PadeFileSystem = {
    join: (...parts) => parts.join("/"),
    jsonFiles: directory =>
      Promise.resolve([...files.keys()].filter(path => path.startsWith(`${directory}/`) && path.endsWith(".json"))),
    readSmall: file => Promise.resolve(files.get(file)),
    firstLine: file => Promise.resolve(files.get(file)?.split("\n")[0]),
    modifiedAt: () => Promise.resolve(ago(HOUR))
  };
  function processes(isAlive: boolean) {
    return {
      isPadeRunning: () => isAlive,
      isPadeAlive: () => isAlive,
      hasPadeAncestor: () => false
    } satisfies PadeProcessView;
  }
  function detector(isAlive: boolean) {
    return new PadeDetector(fakeFiles, processes(isAlive), {
      variables: {
        LOCALAPPDATA: "L:/data"
      },
      home: "H:/home",
      isWindows: true,
      now: () => now
    });
  }

  it("a live discovery file for the project is a bridge link, other projects are ignored", async () => {
    files.set(
      "L:/data/pade/ide-bridge/a.json",
      JSON.stringify({
        protocolVersion: 1,
        projectRoot: "C:\\Work\\App",
        endpoint: "\\\\.\\pipe\\pade-ide-bridge-abc123",
        token: "t",
        processId: 7,
        session: {
          id: "pane-1",
          agent: "claude"
        },
        updatedAt: now
      })
    );

    const link = await detector(true).detect("c:/work/app");
    const other = await detector(true).detect("c:/work/elsewhere");

    expect(link?.kind === "bridge" && link.padeSessionId).toBe("pane-1");
    expect(other).toBeUndefined();
    expect(detector(true).bridgeDirectory()).toBe("L:/data/pade/ide-bridge");
  });
});
