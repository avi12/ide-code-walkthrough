import net from "node:net";
import operatingSystem from "node:os";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { closedSessionNote, createPadeChangeLink } from "@/shared/src/host/pade/pade-changes.ts";
import type { LineNumber, ProjectPath, SessionId, WalkthroughStep } from "@/shared/src/index.ts";
import { padeEndpoint, padeSessionId, PadeToken } from "@/shared/src/node/index.ts";
import type { BridgeLink, PadeLink, PadeReplyOutcome, ResumeLink } from "@/shared/src/node/index.ts";

import { sendToBridge } from "./bridge-client.ts";

const conversationId = brand<SessionId>("conv-1");

describe("PADE change requests", () => {
  const bridge: BridgeLink = {
    kind: "bridge",
    endpoint: padeEndpoint("/tmp/x"),
    token: new PadeToken("secret"),
    padeSessionId: padeSessionId("pane-1"),
    agent: undefined
  };
  const resume: ResumeLink = {
    kind: "resume",
    conversationId,
    agent: "claude"
  };
  const step: WalkthroughStep = {
    file: brand<ProjectPath>("src/retry.ts"),
    lines: {
      start: brand<LineNumber>(1),
      end: brand<LineNumber>(2)
    },
    title: "Retry",
    explanation: "Waits.",
    mermaid: undefined,
    narration: "It waits.",
    focus: [],
    area: undefined
  };

  function setup({
    link,
    outcome = { kind: "delivered" },
    isEnabled = true
  }: {
    link: PadeLink | undefined;
    outcome?: PadeReplyOutcome;
    isEnabled?: boolean;
  }) {
    const recorded: string[] = [];
    const sent: string[] = [];
    const offered = { link };
    let reportBridgeChange: (() => void) | undefined;
    const changes = createPadeChangeLink({
      detect: () => Promise.resolve(offered.link),
      send(_link, text) {
        sent.push(text);
        return Promise.resolve(outcome);
      },
      watch(onBridgeChange) {
        reportBridgeChange = onBridgeChange;
        return () => {
          reportBridgeChange = undefined;
        };
      },
      isEnabled: () => isEnabled,
      onChange: () => undefined
    });
    return {
      offered,
      reportBridgeChange: () => reportBridgeChange?.(),
      recorded,
      sent,
      changes,
      request: () =>
        changes.request({
          text: "back off",
          step,
          record: ({ role, text }) => recorded.push(`${role}:${text}`)
        })
    };
  }

  it("sends the step and the change to a running session", async () => {
    const { recorded, sent, request } = setup({ link: bridge });

    await request();

    expect(sent[0]).toContain("src/retry.ts");
    expect(sent[0]).toContain("back off");
    expect(recorded).toEqual(["user:Change request: back off", "agent:Sent to PADE; follow the change there"]);
  });

  it("never resumes a closed session", async () => {
    const { recorded, sent, changes, request } = setup({ link: resume });

    await request();

    expect(sent).toEqual([]);
    expect(recorded.at(-1)).toBe(`agent:${closedSessionNote()}`);
    expect(changes.isAvailable()).toBe(false);
    expect(changes.status()).toBe("found");
  });

  it("is available only while a session is running", async () => {
    const running = setup({ link: bridge });
    expect(running.changes.isAvailable()).toBe(false);

    await running.changes.refresh();

    expect(running.changes.isAvailable()).toBe(true);
  });

  it("follows PADE quitting and relaunching", async () => {
    const { offered, changes, reportBridgeChange } = setup({ link: bridge });
    await changes.refresh();

    offered.link = undefined;
    reportBridgeChange();
    await vi.waitFor(() => {
      expect(changes.status()).toBeNull();
    });

    offered.link = bridge;
    reportBridgeChange();
    await vi.waitFor(() => {
      expect(changes.status()).toBe("connected");
    });
  });

  it("offers nothing when switched off", async () => {
    const { sent, changes, request } = setup({
      link: bridge,
      isEnabled: false
    });

    await request();

    expect(sent).toEqual([]);
    await changes.refresh();
    expect(changes.isAvailable()).toBe(false);
  });

  it("a failure is worded for the user", async () => {
    const { recorded, request } = setup({
      link: bridge,
      outcome: {
        kind: "failed",
        message: "nope"
      }
    });

    await request();

    expect(recorded.at(-1)).toBe("agent:Could not reach PADE: nope");
  });
});

describe("bridge client over a real pipe", () => {
  function endpointFor(name: string) {
    return process.platform === "win32"
      ? padeEndpoint(`\\\\.\\pipe\\pade-ide-bridge-${name}`)
      : padeEndpoint(path.join(operatingSystem.tmpdir(), `pade-ide-bridge-${name}.sock`));
  }

  function linkTo(endpoint: ReturnType<typeof padeEndpoint>) {
    return {
      kind: "bridge",
      endpoint,
      token: new PadeToken("secret"),
      padeSessionId: padeSessionId("pane-9"),
      agent: undefined
    } satisfies BridgeLink;
  }

  async function serve({
    endpoint,
    answer
  }: {
    endpoint: ReturnType<typeof padeEndpoint>;
    answer: (line: string) => string[];
  }) {
    const received: string[] = [];
    const server = net.createServer(socket => {
      let pending = "";
      socket.on("data", chunk => {
        pending += chunk.toString("utf8");
        for (let end = pending.indexOf("\n"); end >= 0; end = pending.indexOf("\n")) {
          const line = pending.slice(0, end);
          pending = pending.slice(end + 1);
          received.push(line);
          for (const reply of answer(line)) {
            socket.write(`${reply}\n`);
          }
        }
      });
    });
    await new Promise<void>(resolve => server.listen(endpoint, resolve));
    return {
      received,
      close: () => new Promise<void>(resolve => server.close(() => resolve()))
    };
  }

  it("delivers a sanitized reply after the handshake", async () => {
    const endpoint = endpointFor(`a${process.pid}`);
    const server = await serve({
      endpoint,
      answer(line) {
        const message: {
          type: string;
          requestId?: number;
        } = JSON.parse(line);
        return message.type === "hello"
          ? ['{"type":"welcome","protocolVersion":1}']
          : [
              JSON.stringify({
                type: "delivered",
                requestId: message.requestId
              })
            ];
      }
    });

    const outcome = await sendToBridge({
      link: linkTo(endpoint),
      text: "why?\u0007",
      isWindows: process.platform === "win32"
    });
    await server.close();

    expect(outcome).toEqual({ kind: "delivered" });
    expect(server.received).toHaveLength(2);
    expect(JSON.parse(server.received[1] ?? "")).toMatchObject({
      type: "submit",
      sessionId: "pane-9",
      text: "why?"
    });
  });

  it("nothing listening means the session is gone", async () => {
    const outcome = await sendToBridge({
      link: linkTo(endpointFor(`none${process.pid}`)),
      text: "hi",
      isWindows: process.platform === "win32"
    });

    expect(outcome).toEqual({ kind: "sessionGone" });
  }, 10_000);

  it("a wrong token is refused when PADE just closes", async () => {
    const endpoint = endpointFor(`b${process.pid}`);
    const server = await serve({
      endpoint,
      answer: () => []
    });
    const link = linkTo(endpoint);
    const closing = net.createServer(socket => socket.end());
    await server.close();
    await new Promise<void>(resolve => closing.listen(endpoint, resolve));

    const outcome = await sendToBridge({
      link,
      text: "hi",
      isWindows: process.platform === "win32"
    });
    closing.close();

    expect(outcome).toEqual({
      kind: "failed",
      message: "PADE refused the bridge token"
    });
  });
});
