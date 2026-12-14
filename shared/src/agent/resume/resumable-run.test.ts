import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AgentBackend, AgentEvent, AgentRequest, ChatReply } from "@/shared/src/agent-contract.ts";
import { brand } from "@/shared/src/brand.ts";
import type { SessionId } from "@/shared/src/model.ts";
import { parseAnswer } from "@/shared/src/walkthrough/parsing/walkthrough-parser.ts";

import { askThroughOutages, MAX_RESENDS_AFTER_DROP } from "./ask-through-outages.ts";
import { readPartialAnswer } from "./partial-answer.ts";
import { MAX_FRUITLESS_ATTEMPTS, startResumableRun } from "./resumable-run.ts";

const LONG_ENOUGH_MS = 60_000;

function step(title: string) {
  return JSON.stringify({
    file: "a.ts",
    startLine: 1,
    title,
    explanation: `About {${title}} and "it"]`
  });
}

const CUT = `Here it is.\n\n\`\`\`walkthrough\n{"title":"Flow","summary":"S","steps":[${step("one")},${step("two")},{"file":"a.ts","startL`;
const REST = `\`\`\`walkthrough\n{"title":"Other","steps":[${step("three")}]}\n\`\`\``;

function scripted() {
  const requests: AgentRequest[] = [];
  const listeners: ((event: AgentEvent) => void)[] = [];
  const cancel = vi.fn();
  const backend: AgentBackend = {
    agent: "claude",
    start({ request, onEvent }) {
      requests.push(request);
      listeners.push(onEvent);
      return { cancel };
    }
  };
  const events: AgentEvent[] = [];
  const run = startResumableRun({
    backend,
    request: {
      projectRoot: "/p",
      prompt: "How?",
      resumeSessionId: undefined,
      model: undefined,
      effort: undefined
    },
    onEvent: event => events.push(event)
  });
  function emit(event: AgentEvent) {
    listeners.at(-1)?.(event);
  }
  function drop(written?: string) {
    if (written !== undefined) {
      emit({
        type: "delta",
        text: written
      });
    }

    emit({
      type: "failed",
      message: "API Error: Connection error."
    });
  }
  return {
    requests,
    events,
    run,
    emit,
    drop,
    cancel
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a run cut off by the network", () => {
  it("reads only the steps that arrived whole", () => {
    expect(readPartialAnswer(CUT).steps.map(item => item.title)).toEqual(["one", "two"]);
    expect(readPartialAnswer("no block yet").steps).toEqual([]);
  });

  it("asks only for the missing steps once back, and splices them on", async () => {
    const { requests, events, emit, drop } = scripted();
    emit({
      type: "session",
      sessionId: brand<SessionId>("s1")
    });
    drop(CUT);
    expect(events.at(-1)).toMatchObject({ type: "progress" });
    expect(events.some(event => event.type === "failed")).toBe(false);

    // Still offline: nothing arrives, and it goes on waiting
    await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS);
    drop();
    await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS);
    expect(requests).toHaveLength(3);
    expect(requests[2]?.resumeSessionId).toBe("s1");
    expect(requests[2]?.prompt).toContain("only the steps that come after step 2");

    emit({
      type: "finished",
      text: REST,
      sessionId: undefined
    });
    const last = events.at(-1);
    const answer = parseAnswer(last?.type === "finished" ? last.text : "");
    expect(answer.prose).toBe("Here it is.");
    expect(answer.walkthrough?.title).toBe("Flow");
    expect(answer.walkthrough?.steps.map(item => item.title)).toEqual(["one", "two", "three"]);
  });

  it("stops waiting on cancel", async () => {
    const { requests, run, drop } = scripted();
    drop(CUT);
    run.cancel();
    await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS);
    expect(requests).toHaveLength(1);
  });

  it("gives up when attempts keep writing without getting further", async () => {
    const { requests, events, drop } = scripted();
    for (let attempt = 0; attempt < MAX_FRUITLESS_ATTEMPTS; attempt += 1) {
      drop("Let me look");
      await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS);
    }
    expect(requests).toHaveLength(MAX_FRUITLESS_ATTEMPTS);
    expect(events.at(-1)?.type).toBe("failed");
  });

  it("fails at once for anything but the network", async () => {
    const { requests, events, emit } = scripted();
    emit({
      type: "failed",
      message: "Invalid API key"
    });
    await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS);
    expect(events).toHaveLength(1);
    expect(requests).toHaveLength(1);
  });
});

describe("a chat message cut off by the network", () => {
  async function askUntilSettled({ network, failures }: { network: "unsent" | "dropped"; failures: number }) {
    let calls = 0;
    const asked = askThroughOutages({
      ask() {
        calls += 1;
        return Promise.resolve<ChatReply>(
          calls > failures
            ? {
                type: "answered",
                text: "ok",
                conversation: undefined
              }
            : {
                type: "failed",
                message: "offline",
                network
              }
        );
      },
      onWaiting: () => undefined,
      onResending: () => undefined,
      signal: new AbortController().signal
    });
    await vi.advanceTimersByTimeAsync(LONG_ENOUGH_MS * (failures + 1));
    return {
      reply: await asked,
      calls
    };
  }

  it("waits as long as it takes for one that never left", async () => {
    expect(
      await askUntilSettled({
        network: "unsent",
        failures: 10
      })
    ).toMatchObject({
      calls: 11,
      reply: {
        type: "answered"
      }
    });
  });

  it("resends one that may have been billed only a few times", async () => {
    expect(
      await askUntilSettled({
        network: "dropped",
        failures: 10
      })
    ).toMatchObject({
      calls: MAX_RESENDS_AFTER_DROP + 1,
      reply: {
        type: "failed"
      }
    });
  });
});
