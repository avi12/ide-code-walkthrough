import { describe, expect, it } from "vitest";

import type { AgentEvent, ChatReply } from "@/shared/src/agent-contract.ts";
import { CANCELLED_MESSAGE } from "@/shared/src/agent/run/run-transcript.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { runTextToolAgent } from "./text-tool-agent.ts";
import type { TextToolAgentOptions } from "./text-tool-agent.ts";

function session(text: string) {
  const id = sessionId(text);
  if (id === undefined) {
    throw new Error("bad test id");
  }

  return id;
}

const WALKTHROUGH =
  "It starts in main.\n\n```walkthrough\n" +
  '{"title":"How","summary":"s","steps":[{"file":"a.kt","startLine":1,"endLine":1,"title":"t",' +
  '"explanation":"e","narration":"n"}]}\n```';

interface RunOptions {
  readonly session?: SessionId;
  readonly aborted?: boolean;
}

async function run({ replies, options = {} }: { replies: readonly ChatReply[]; options?: RunOptions }) {
  const prompts: string[] = [];
  const remaining = [...replies];
  const agentOptions: TextToolAgentOptions = {
    serviceName: "Chat",
    transport: {
      async ask({ prompt }) {
        prompts.push(prompt);
        const next = remaining.shift();
        if (next === undefined) {
          throw new Error("no more replies");
        }

        return next;
      }
    },
    tools: async call => ({
      call,
      progress: "Reading a.kt",
      text: "1| fun main() {}"
    }),
    maxRounds: 3
  };
  const events: AgentEvent[] = [];
  const controller = new AbortController();
  if (options.aborted === true) {
    controller.abort();
  }

  await runTextToolAgent({
    options: agentOptions,
    task: "task",
    session: options.session,
    emit: batch => events.push(...batch),
    signal: controller.signal
  });
  return {
    events,
    prompts
  } satisfies {
    events: AgentEvent[];
    prompts: string[];
  };
}

describe("the text tool agent", () => {
  it("explores with tools, then finishes with the walkthrough and the conversation id", async () => {
    const id = session("conversation");
    const { events, prompts } = await run({
      replies: [
        {
          type: "answered",
          text: 'Looking.\n```tools\n[{"tool":"read","path":"a.kt"}]\n```',
          conversation: id
        },
        {
          type: "answered",
          text: WALKTHROUGH,
          conversation: session("another")
        }
      ]
    });
    expect(events).toEqual([
      {
        type: "progress",
        text: "Asking Chat (message 1 of 3)"
      },
      {
        type: "session",
        sessionId: id
      },
      {
        type: "delta",
        text: "Looking."
      },
      {
        type: "progress",
        text: "Reading a.kt"
      },
      {
        type: "progress",
        text: "Asking Chat (message 2 of 3)"
      },
      {
        type: "finished",
        text: WALKTHROUGH,
        sessionId: id
      }
    ]);
    expect(prompts[1]).toContain("1| fun main() {}");
  });

  it("keeps the id of a resumed conversation", async () => {
    const resumed = session("earlier");
    const { events } = await run({
      replies: [
        {
          type: "answered",
          text: "Short answer.",
          conversation: session("new")
        }
      ],
      options: {
        session: resumed
      }
    });
    expect(events[0]).toEqual({
      type: "session",
      sessionId: resumed
    });
    expect(events.at(-1)).toEqual({
      type: "finished",
      text: "Short answer.",
      sessionId: resumed
    });
  });

  it("fails the run once on a failed message", async () => {
    const { events } = await run({
      replies: [
        {
          type: "failed",
          message: "allowance spent"
        }
      ]
    });
    expect(events).toEqual([
      {
        type: "progress",
        text: "Asking Chat (message 1 of 3)"
      },
      {
        type: "failed",
        message: "allowance spent"
      }
    ]);
  });

  it("fails when files are still asked for on the last message", async () => {
    const tools: ChatReply = {
      type: "answered",
      text: '```tools\n[{"tool":"list"}]\n```',
      conversation: undefined
    };
    const { events } = await run({ replies: [tools, tools, tools] });
    expect(events.at(-1)).toEqual({
      type: "failed",
      message: "Chat still asked for files after 3 messages"
    });
    expect(events.filter(event => event.type === "failed" || event.type === "finished")).toHaveLength(1);
  });

  it("ends a cancelled run as cancelled without asking", async () => {
    const { events, prompts } = await run({
      replies: [],
      options: {
        aborted: true
      }
    });
    expect(events).toEqual([
      {
        type: "failed",
        message: CANCELLED_MESSAGE
      }
    ]);
    expect(prompts).toEqual([]);
  });
});
