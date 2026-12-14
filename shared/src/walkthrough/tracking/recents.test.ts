import { describe, expect, it } from "vitest";

import { brand } from "@/shared/src/brand.ts";
import type { ChatId, ChatTurn, TurnId, Walkthrough, WalkthroughStep } from "@/shared/src/model.ts";
import { chatId, lineRange, projectPath, turnId } from "@/shared/src/walkthrough/model/brands.ts";
import { isChatTurn, isLineRange, isProjectPath, isWalkthrough } from "@/shared/src/walkthrough/model/guards.ts";

import { areaName } from "./area.ts";
import { decodeChat, encodeChat, MAX_RECENT_CHATS, titleOf, upsertRecent } from "./recents.ts";

function required<T>(value: T | undefined) {
  if (value === undefined) {
    throw new Error("bad fixture");
  }

  return value;
}

const step: WalkthroughStep = {
  file: required(projectPath("src/a.kt")),
  lines: required(
    lineRange({
      start: 1,
      end: 5
    })
  ),
  title: "Start",
  explanation: "It starts",
  mermaid: "flowchart LR\n A --> B",
  narration: "Starts",
  area: areaName("Src"),
  focus: [
    required(
      lineRange({
        start: 1,
        end: 2
      })
    ),
    required(
      lineRange({
        start: 3,
        end: 5
      })
    )
  ]
};
const walkthrough: Walkthrough = {
  title: "Startup",
  summary: "Sum",
  steps: [
    step,
    {
      ...step,
      mermaid: undefined
    }
  ]
};
const turns: ChatTurn[] = [
  {
    id: required(turnId(0)),
    role: "user",
    text: 'How does "startup" work?\nPlease be brief',
    walkthrough: undefined
  },
  {
    id: required(turnId(1)),
    role: "agent",
    text: "Here",
    walkthrough
  }
];

describe("recent chat codec", () => {
  it("turns survive being written and read back", () => {
    const decoded = decodeChat(encodeChat(turns));
    expect(decoded.ok && decoded.value).toStrictEqual(turns);
  });

  it("text that is not a saved chat reads as an error", () => {
    expect(decodeChat("not json").ok).toBe(false);
    expect(decodeChat('[{"id":"x"}]').ok).toBe(false);
  });

  it("a saved line range the model refuses is an error", () => {
    const bad =
      '[{"id":1,"role":"agent","text":"t","walkthrough":{"title":"T","summary":"s","steps":[' +
      '{"file":"a.kt","start":5,"end":2,"title":"S","explanation":"E","narration":"N"}]}}]';
    expect(decodeChat(bad).ok).toBe(false);
  });

  it("a chat saved before areas existed gets its areas from the path when opened", () => {
    const old =
      '[{"id":1,"role":"AGENT","text":"t","walkthrough":{"title":"T","summary":"s","steps":[' +
      '{"file":"backend/api/Router.kt","start":1,"end":5,"title":"S","explanation":"E","narration":"N"}]}}]';
    const decoded = decodeChat(old);
    const decodedStep = decoded.ok ? decoded.value[0]?.walkthrough?.steps[0] : undefined;
    expect(decodedStep?.area).toBe("Backend");
    expect(decodedStep?.focus).toEqual([]);
  });

  it("decoded values pass the type guards", () => {
    const decoded = decodeChat(encodeChat(turns));
    expect(decoded.ok && decoded.value.every(isChatTurn)).toBe(true);
    expect(isWalkthrough(walkthrough)).toBe(true);
    expect(
      isChatTurn({
        ...turns[0],
        id: 1.5
      })
    ).toBe(false);
    expect(isProjectPath("/abs")).toBe(false);
    expect(
      isLineRange({
        start: 5,
        end: 2
      })
    ).toBe(false);
    expect(
      isWalkthrough({
        ...walkthrough,
        steps: [
          {
            ...step,
            focus: [
              required(
                lineRange({
                  start: 40,
                  end: 41
                })
              )
            ]
          }
        ]
      })
    ).toBe(false);
  });
});

describe("recent list", () => {
  it("a chat's title is its first question's first line, cut when long", () => {
    expect(titleOf(turns)).toBe('How does "startup" work?');
    const long: ChatTurn[] = [
      {
        id: brand<TurnId>(0),
        role: "user",
        text: "x".repeat(600),
        walkthrough: undefined
      }
    ];
    expect(titleOf(long).length).toBe(501);
    const medium: ChatTurn[] = [
      {
        id: brand<TurnId>(0),
        role: "user",
        text: "y".repeat(200),
        walkthrough: undefined
      }
    ];
    expect(titleOf(medium)).toBe("y".repeat(200));
    expect(titleOf([])).toBe("Chat");
  });

  it("a chat moves to the front when it is kept again, and the oldest are dropped", () => {
    const ids = Array.from({ length: MAX_RECENT_CHATS }, (_, index) => required(chatId(`c${index + 1}`)));
    function identity(id: ChatId) {
      return id;
    }
    let full: ChatId[] = [];
    for (const id of ids) {
      full = upsertRecent({
        list: full,
        chat: id,
        idOf: identity
      });
    }
    expect(full).toEqual([...ids].reverse());
    const again = upsertRecent({
      list: full,
      chat: required(chatId("c5")),
      idOf: identity
    });
    expect(again[0]).toBe("c5");
    expect(again.length).toBe(MAX_RECENT_CHATS);
    const extra = upsertRecent({
      list: full,
      chat: required(chatId("new")),
      idOf: identity
    });
    expect(extra.length).toBe(MAX_RECENT_CHATS);
    expect(extra[0]).toBe("new");
    expect(extra).not.toContain("c1");
  });
});
