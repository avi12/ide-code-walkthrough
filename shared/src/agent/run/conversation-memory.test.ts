import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { SessionId } from "@/shared/src/model.ts";

import { createConversationMemory } from "./conversation-memory.ts";

const id = brand<SessionId>("c");

describe("ConversationMemory", () => {
  it.each([undefined, id])("returns just the prompt for a new conversation, named %s", name => {
    expect(
      createConversationMemory().withHistory({
        id: name,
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
      id: brand<SessionId>("a"),
      request: "q",
      answer: "a"
    });
    memory.remember({
      id: brand<SessionId>("b"),
      request: "q",
      answer: "b"
    });
    expect(
      memory.withHistory({
        id: brand<SessionId>("a"),
        prompt: "p"
      })
    ).toBe("p");
  });
});
