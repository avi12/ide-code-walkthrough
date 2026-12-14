import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ChatId, SessionId, TurnId } from "@/shared/src/index.ts";

import { EMPTY_SNAPSHOT } from "./snapshot.ts";
import type { SessionSnapshot } from "./snapshot.ts";
import { decodeSwapState, encodeSwapState } from "./swap-state.ts";

describe("the chat across a hot swap", () => {
  it("comes back as it was", () => {
    const turns: SessionSnapshot["turns"] = [
      {
        id: brand<TurnId>(0),
        role: "user",
        text: "how?",
        walkthrough: undefined
      }
    ];
    const kept = encodeSwapState({
      snapshot: {
        ...EMPTY_SNAPSHOT,
        chatId: brand<ChatId>("chat-1"),
        turns
      },
      sessionId: brand<SessionId>("s1")
    });

    expect(decodeSwapState(kept)).toEqual({
      id: "chat-1",
      turns,
      sessionId: "s1",
      cursor: undefined
    });
  });

  it("ignores what it did not write", () => {
    expect(decodeSwapState({ chatId: 1 })).toBeUndefined();
    expect(decodeSwapState(undefined)).toBeUndefined();
  });
});
