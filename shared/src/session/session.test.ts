import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import { translate } from "@/shared/src/i18n/index.ts";
import type {
  AgentBackend,
  AgentEvent,
  AgentRequest,
  ChatId,
  LineNumber,
  ProjectPath,
  SessionId,
  TurnId,
  Walkthrough
} from "@/shared/src/index.ts";
import { readSettings } from "@/shared/src/settings/index.ts";

import { createAgentConversation } from "./agent/agent-conversation.ts";
import { createSessionStore } from "./state/session-store.ts";
import { currentStep, EMPTY_SNAPSHOT, moveBy, moveTo, stepCount } from "./state/snapshot.ts";
import { createWalkthroughSession } from "./walkthrough-session.ts";

const ids = {
  turnId: (value: number) => brand<TurnId>(value),
  newChatId: () => brand<ChatId>("chat-1")
};

function step(title: string) {
  return {
    file: brand<ProjectPath>("a.ts"),
    lines: {
      start: brand<LineNumber>(1),
      end: brand<LineNumber>(2)
    },
    title,
    explanation: "",
    mermaid: undefined,
    narration: "",
    area: undefined,
    focus: []
  };
}

const walkthrough: Walkthrough = {
  title: "w",
  summary: "s",
  steps: [step("one"), step("two"), step("three")]
};

/** An agent's answer that holds the walkthrough. */
const WALK = `\`\`\`walkthrough\n${JSON.stringify({
  title: "w",
  summary: "s",
  steps: ["one", "two", "three"].map(title => ({
    file: "a.ts",
    startLine: 1,
    endLine: 2,
    title,
    explanation: "e",
    narration: ""
  }))
})}\n\`\`\``;

describe("snapshot reducer", () => {
  const store = createSessionStore(ids);
  store.addTurn({
    role: "user",
    text: "q"
  });
  const answer = store.addTurn({
    role: "agent",
    text: "a",
    walkthrough
  });
  const base = {
    ...store.current,
    cursor: {
      turn: answer.id,
      stepIndex: 0
    }
  };

  it("moves within range only", () => {
    expect(currentStep(base)?.title).toBe("one");
    expect(stepCount(base)).toBe(3);
    expect(
      moveBy({
        snapshot: base,
        delta: 1
      }).cursor?.stepIndex
    ).toBe(1);
    expect(
      moveBy({
        snapshot: base,
        delta: -1
      })
    ).toBe(base);
    expect(
      moveBy({
        snapshot: moveBy({
          snapshot: moveBy({
            snapshot: base,
            delta: 1
          }),
          delta: 1
        }),
        delta: 1
      }).cursor?.stepIndex
    ).toBe(2);
    expect(
      moveTo({
        snapshot: base,
        target: {
          turn: answer.id,
          stepIndex: 9
        }
      })
    ).toBe(base);
  });

  it("has no step without a cursor", () => {
    expect(currentStep(EMPTY_SNAPSHOT)).toBeUndefined();
    expect(
      moveBy({
        snapshot: EMPTY_SNAPSHOT,
        delta: 1
      })
    ).toBe(EMPTY_SNAPSHOT);
  });
});

describe("SessionStore", () => {
  it("numbers turns, assigns a chat and tells listeners", () => {
    const store = createSessionStore(ids);
    const seen: number[] = [];
    store.subscribe(snapshot => seen.push(snapshot.turns.length));
    store.addTurn({
      role: "user",
      text: "q"
    });
    store.addTurn({
      role: "agent",
      text: "a"
    });
    expect(store.current.turns.map(turn => turn.id)).toEqual([0, 1]);
    expect(store.current.chatId).toBe("chat-1");
    expect(seen).toEqual([1, 2]);
    store.clearTurns();
    expect(store.current.turns).toEqual([]);
    expect(store.current.chatId).toBeUndefined();
  });
});

function backendOf(script: (onEvent: (event: AgentEvent) => void, request: AgentRequest) => void) {
  return {
    agent: "claude",
    start({ request, onEvent }: { request: AgentRequest; onEvent: (event: AgentEvent) => void }) {
      script(onEvent, request);
      return { cancel: () => undefined };
    }
  } satisfies AgentBackend;
}

function sessionWith(backend: AgentBackend | undefined) {
  const store = createSessionStore(ids);
  const answered: string[] = [];
  const conversation = createAgentConversation({
    store,
    projectRoot: "/repo",
    directory: {
      resolve: () => Promise.resolve(backend),
      offered: () => Promise.resolve(["claude"])
    },
    settings: () => readSettings({ get: () => undefined }),
    onAnswered: ({ sessionId }) => answered.push(sessionId ?? "none")
  });
  const session = createWalkthroughSession({
    store,
    conversation,
    history: {
      find: () => undefined
    },
    chooseAgent: () => Promise.resolve()
  });
  return {
    store,
    session,
    answered
  };
}

describe("AgentConversation", () => {
  it("streams, parses the answer and starts at the first step", async () => {
    const prompts: string[] = [];
    const { session, store, answered } = sessionWith(
      backendOf((onEvent, request) => {
        prompts.push(request.prompt);
        onEvent({
          type: "progress",
          text: "reading"
        });
        onEvent({
          type: "delta",
          text: "wa"
        });
        expect(store.current.streamingText).toBe("wa");
        onEvent({
          type: "finished",
          text: WALK,
          sessionId: brand<SessionId>("s1")
        });
      })
    );
    await session.ask("  how?  ");
    expect(prompts).toHaveLength(1);
    expect(prompts[0]).toContain("## The question\nhow?");
    expect(store.current.isBusy).toBe(false);
    expect(store.current.turns.map(turn => turn.role)).toEqual(["user", "agent"]);
    expect(store.current.cursor?.stepIndex).toBe(0);
    expect(answered).toEqual(["s1"]);
    session.next();
    expect(currentStep(session.current)?.title).toBe("two");
  });

  it("keeps a question about a step under that step", async () => {
    const { session, store } = sessionWith(
      backendOf((onEvent, request) => {
        onEvent({
          type: "finished",
          text: request.prompt.includes("## The question\nwhy?") ? "because" : WALK,
          sessionId: brand<SessionId>("s1")
        });
      })
    );
    await session.ask("how?");
    session.next();
    await session.reply("why?");
    expect(store.current.turns).toHaveLength(2);
    expect(store.current.cursor?.stepIndex).toBe(1);
    expect(currentStep(session.current)?.thread).toEqual([
      {
        role: "user",
        text: "why?"
      },
      {
        role: "agent",
        text: "because"
      }
    ]);
  });

  it("resumes the agent session on the next prompt", async () => {
    const resumes: unknown[] = [];
    const { session } = sessionWith(
      backendOf((onEvent, request) => {
        resumes.push(request.resumeSessionId);
        onEvent({
          type: "finished",
          text: "plain",
          sessionId: brand<SessionId>("s9")
        });
      })
    );
    await session.ask("one");
    await session.reply("two");
    expect(resumes).toEqual([undefined, "s9"]);
    session.reset();
    await session.ask("three");
    expect(resumes.at(-1)).toBeUndefined();
  });

  it("reports a failure as an agent turn", async () => {
    const { session, store } = sessionWith(
      backendOf(onEvent =>
        onEvent({
          type: "failed",
          message: "boom"
        })
      )
    );
    await session.ask("q");
    expect(store.current.turns.at(-1)?.text).toBe("The agent failed: boom");
    expect(store.current.isBusy).toBe(false);
  });

  it("says so when no agent is installed", async () => {
    const { session, store } = sessionWith(undefined);
    await session.ask("q");
    expect(store.current.turns.at(-1)?.text).toBe(translate("no_agent"));
  });

  it("ignores events of a cancelled run", async () => {
    let emit: ((event: AgentEvent) => void) | undefined;
    const { session, store } = sessionWith(
      backendOf(onEvent => {
        emit = onEvent;
      })
    );
    await session.ask("q");
    session.cancel();
    emit?.({
      type: "finished",
      text: "late",
      sessionId: undefined
    });
    expect(store.current.turns).toHaveLength(1);
  });
});
