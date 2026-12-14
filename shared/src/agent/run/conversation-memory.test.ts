import { describe, expect, it } from "vitest";

import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { createConversationMemory } from "./conversation-memory.ts";

function session(text: string) {
  const id = sessionId(text);
  if (id === undefined) {
    throw new Error("bad test id");
  }

  return id;
}

const id = session("c");

describe("ConversationMemory", () => {
  it("returns just the prompt for a new conversation", () => {
    expect(
      createConversationMemory().withHistory({
        id: undefined,
        prompt: "prompt"
      })
    ).toBe("prompt");
    expect(
      createConversationMemory().withHistory({
        id,
        prompt: "prompt"
      })
    ).toBe("prompt");
  });

  it("replays earlier turns on a follow-up, oldest first", () => {
    const memory = createConversationMemory();
    memory.remember({
      id,
      request: "first question",
      answer: "first answer"
    });
    memory.remember({
      id,
      request: "second question",
      answer: "second answer"
    });
    const prompt = memory.withHistory({
      id,
      prompt: "follow-up"
    });
    expect(prompt.startsWith("# Earlier in this conversation")).toBe(true);
    expect(prompt.indexOf("first answer")).toBeLessThan(prompt.indexOf("second answer"));
    expect(prompt.endsWith("# Now\n\nfollow-up")).toBe(true);
  });

  it("replays only the newest turns that fit", () => {
    const memory = createConversationMemory({ maxHistoryLength: 120 });
    memory.remember({
      id,
      request: "old",
      answer: "a".repeat(100)
    });
    memory.remember({
      id,
      request: "new",
      answer: "b"
    });
    const prompt = memory.withHistory({
      id,
      prompt: "p"
    });
    expect(prompt).toContain("You answered\nb");
    expect(prompt).not.toContain("aaaa");
  });

  it("forgets the least recently used conversation", () => {
    const memory = createConversationMemory({ maxConversations: 1 });
    memory.remember({
      id: session("a"),
      request: "q",
      answer: "a"
    });
    memory.remember({
      id: session("b"),
      request: "q",
      answer: "b"
    });
    expect(
      memory.withHistory({
        id: session("a"),
        prompt: "p"
      })
    ).toBe("p");
  });
});
