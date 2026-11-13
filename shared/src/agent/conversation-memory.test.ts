import { describe, expect, it } from "vitest";

import type { SessionId } from "@/shared/src/model.ts";
import { sessionId } from "@/shared/src/walkthrough/index.ts";

import { ConversationMemory } from "./conversation-memory.ts";

function session(text: string): SessionId {
  const id = sessionId(text);
  if (id === undefined) {
    throw new Error("bad test id");
  }

  return id;
}

const id = session("c");

describe("ConversationMemory", () => {
  it("returns just the prompt for a new conversation", () => {
    expect(new ConversationMemory().withHistory(undefined, "prompt")).toBe("prompt");
    expect(new ConversationMemory().withHistory(id, "prompt")).toBe("prompt");
  });

  it("replays earlier turns on a follow-up, oldest first", () => {
    const memory = new ConversationMemory();
    memory.remember(id, "first question", "first answer");
    memory.remember(id, "second question", "second answer");
    const prompt = memory.withHistory(id, "follow-up");
    expect(prompt.startsWith("# Earlier in this conversation")).toBe(true);
    expect(prompt.indexOf("first answer")).toBeLessThan(prompt.indexOf("second answer"));
    expect(prompt.endsWith("# Now\n\nfollow-up")).toBe(true);
  });

  it("replays only the newest turns that fit", () => {
    const memory = new ConversationMemory({ maxHistoryLength: 120 });
    memory.remember(id, "old", "a".repeat(100));
    memory.remember(id, "new", "b");
    const prompt = memory.withHistory(id, "p");
    expect(prompt).toContain("You answered\nb");
    expect(prompt).not.toContain("aaaa");
  });

  it("forgets the least recently used conversation", () => {
    const memory = new ConversationMemory({ maxConversations: 1 });
    memory.remember(session("a"), "q", "a");
    memory.remember(session("b"), "q", "b");
    expect(memory.withHistory(session("a"), "p")).toBe("p");
  });
});
