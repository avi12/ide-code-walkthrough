import net from "node:net";
import operatingSystem from "node:os";
import path from "node:path";

import type { SessionId } from "@ide-code-walkthrough/shared";
import { padeEndpoint, padeSessionId, PadeToken } from "@ide-code-walkthrough/shared/node";
import type { BridgeLink, PadeLink, PadeReplyOutcome, ResumeLink } from "@ide-code-walkthrough/shared/node";
import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";

import { sendToBridge } from "./bridge-client.ts";
import { NO_SESSION_NOTE, PadeReplies } from "./pade-replies.ts";
import type { PadeReplySink } from "./pade-replies.ts";
import { routingOf } from "./reply-routing.ts";

const conversationId = brand<SessionId>("conv-1");

describe("reply routing", () => {
  it("PADE is effective only when chosen, linked and enabled", () => {
    expect(
      routingOf({
        chosen: "PADE",
        hasLink: true,
        isPadeReplyEnabled: true
      })
    ).toEqual({
      chosen: "PADE",
      canReplyToPade: true,
      effective: "PADE"
    });
    expect(
      routingOf({
        chosen: "CHAT",
        hasLink: true,
        isPadeReplyEnabled: true
      }).effective
    ).toBe("CHAT");
    expect(
      routingOf({
        chosen: "PADE",
        hasLink: false,
        isPadeReplyEnabled: true
      })
    ).toEqual({
      chosen: "PADE",
      canReplyToPade: false,
      effective: "CHAT"
    });
    expect(
      routingOf({
        chosen: "PADE",
        hasLink: true,
        isPadeReplyEnabled: false
      }).effective
    ).toBe("CHAT");
  });
});

describe("PADE replies", () => {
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

  function setup({
    link,
    outcome = { kind: "delivered" }
  }: {
    link: PadeLink | undefined;
    outcome?: PadeReplyOutcome;
  }) {
    const events: string[] = [];
    const sent: string[] = [];
    const sink: PadeReplySink = {
      addUserTurn: text => events.push(`user:${text}`),
      addAgentNote: text => events.push(`note:${text}`),
      setBusy: progress => events.push(`busy:${progress}`),
      resume(prompt, target) {
        events.push(`resume:${target.conversationId}:${prompt}`);
        return Promise.resolve();
      }
    };
    const replies = new PadeReplies({
      detect: () => Promise.resolve(link),
      send(_link, text) {
        sent.push(text);
        return Promise.resolve(outcome);
      },
      isEnabled: () => true,
      onChange: () => events.push("changed")
    });
    return {
      events,
      sent,
      sink,
      replies
    };
  }

  it("no link says so in the chat", async () => {
    const { events, sink, replies } = setup({ link: undefined });

    await replies.reply({
      text: "why?",
      prompt: "prompt",
      sink
    });

    expect(events).toEqual(["user:why?", `note:${NO_SESSION_NOTE}`]);
  });

  it("a bridge link sends the prompt and reports the outcome", async () => {
    const { events, sent, sink, replies } = setup({ link: bridge });

    await replies.reply({
      text: "why?",
      prompt: "the prompt",
      sink
    });

    expect(sent).toEqual(["the prompt"]);
    expect(events).toEqual([
      "user:why?",
      "changed",
      "busy:Sending to PADE",
      "busy:undefined",
      "note:Sent to the PADE session; the answer continues there"
    ]);
  });

  it("a gone session and a failure are worded for the user", async () => {
    const gone = setup({
      link: bridge,
      outcome: {
        kind: "sessionGone"
      }
    });
    const broken = setup({
      link: bridge,
      outcome: {
        kind: "failed",
        message: "nope"
      }
    });

    await gone.replies.reply({
      text: "a",
      prompt: "p",
      sink: gone.sink
    });
    await broken.replies.reply({
      text: "a",
      prompt: "p",
      sink: broken.sink
    });

    expect(gone.events.at(-1)).toBe("note:The PADE session is gone; reply again to continue here");
    expect(broken.events.at(-1)).toBe("note:Could not reach PADE: nope");
  });

  it("a resume link continues the PADE conversation headlessly", async () => {
    const { events, sink, replies } = setup({ link: resume });

    await replies.reply({
      text: "why?",
      prompt: "the prompt",
      sink
    });

    expect(events).toContain("resume:conv-1:the prompt");
  });

  it("a link makes PADE replyable, and the choice is kept", async () => {
    const { replies } = setup({ link: bridge });
    expect(replies.routing().canReplyToPade).toBe(false);

    await replies.refresh();
    replies.setTarget("PADE");

    expect(replies.routing()).toEqual({
      chosen: "PADE",
      canReplyToPade: true,
      effective: "PADE"
    });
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
        const message = JSON.parse(line) as {
          type: string;
          requestId?: number;
        };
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
