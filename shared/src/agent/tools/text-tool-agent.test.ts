import { describe, expect, it } from "vitest";

import type { AgentEvent, ChatReply } from "@/shared/src/agent-contract.ts";
import { CANCELLED_MESSAGE } from "@/shared/src/agent/run/run-transcript.ts";
import { brand } from "@/shared/src/brand.ts";
import type { SessionId } from "@/shared/src/model.ts";

import { runTextToolAgent } from "./text-tool-agent.ts";

const WALKTHROUGH =
  "It starts in main.\n\n```walkthrough\n" +
  '{"title":"How","summary":"s","steps":[{"file":"a.kt","startLine":1,"endLine":1,"title":"t",' +
  '"explanation":"e","narration":"n"}]}\n```';

/** Runs the agent against a chat that gives `replies` in turn. */
async function run({
  replies,
  session,
  signal = new AbortController().signal
}: {
  replies: readonly ChatReply[];
  session?: SessionId;
  signal?: AbortSignal;
}) {
  const prompts: string[] = [];
  const events: AgentEvent[] = [];
  const remaining = replies.values();
  await runTextToolAgent({
    serviceName: "Chat",
    transport: {
      ask({ prompt }) {
        prompts.push(prompt);
        const next = remaining.next().value;
        return next === undefined ? Promise.reject(new Error("no more replies")) : Promise.resolve(next);
      }
    },
    tools: async call => ({
      call,
      progress: "Reading a.kt",
      text: "1| fun main() {}"
    }),
    maxRounds: 3,
    task: "task",
    session,
    emit: batch => events.push(...batch),
    signal
  });
  return {
    events,
    prompts
  };
}

describe("the text tool agent", () => {
  it("explores with tools, then finishes with the walkthrough and the conversation id", async () => {
    const id = brand<SessionId>("conversation");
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
          conversation: brand<SessionId>("another")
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
    const resumed = brand<SessionId>("earlier");
    const { events } = await run({
      replies: [
        {
          type: "answered",
          text: "Short answer.",
          conversation: brand<SessionId>("new")
        }
      ],
      session: resumed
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
      signal: AbortSignal.abort()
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
