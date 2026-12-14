import { describe, expect, it } from "vitest";

import { draftKeyOf } from "@/shared/src/protocol/schema/draft-key.ts";
import { stepKey } from "@/shared/src/protocol/schema/ids.ts";
import { chatId, contentHash, reliedPath } from "@/shared/src/walkthrough/model/brands.ts";

import { createReplyDrafts, MAX_REPLY_DRAFTS, type ReplyDrafts, replyDraftsSchema } from "./reply-drafts.ts";

function relying(text: string) {
  const path = reliedPath("src/a.ts");
  const hash = contentHash(text.repeat(64));
  if (!path || !hash) {
    throw new Error("bad fixture");
  }

  return [
    {
      path,
      hash
    }
  ];
}

function keyOf({ step, code, chat = "one" }: { step: string; code?: string; chat?: string }) {
  return draftKeyOf({
    chatId: chatId(chat),
    key: stepKey(step),
    reliesOn: code === undefined ? undefined : relying(code)
  });
}

function memoryDrafts() {
  let saved: ReplyDrafts = [];
  const drafts = createReplyDrafts({
    load: () => saved,
    save: next => (saved = replyDraftsSchema.parse(JSON.parse(JSON.stringify(next))))
  });
  return {
    ...drafts,
    saved: () => saved
  };
}

describe("the draft key", () => {
  it("is the same for the same step about the same code", () => {
    expect(
      keyOf({
        step: "1",
        code: "a"
      })
    ).toEqual(
      keyOf({
        step: "1",
        code: "a"
      })
    );
  });

  it("differs by step, by chat and by the code relied on", () => {
    const key = keyOf({
      step: "1",
      code: "a"
    });
    expect(
      keyOf({
        step: "2",
        code: "a"
      })
    ).not.toEqual(key);
    expect(
      keyOf({
        step: "1",
        code: "a",
        chat: "two"
      })
    ).not.toEqual(key);
    expect(
      keyOf({
        step: "1",
        code: "b"
      })
    ).not.toEqual(key);
    expect(keyOf({ step: "1" }).code).toBeNull();
  });
});

describe("reply drafts", () => {
  it("keeps one per step, and clears only the one sent", () => {
    const drafts = memoryDrafts();
    const first = keyOf({
      step: "1",
      code: "a"
    });
    const second = keyOf({
      step: "2",
      code: "a"
    });
    drafts.write({
      key: first,
      text: "one"
    });
    expect(drafts.text(second)).toBe("");
    drafts.write({
      key: second,
      text: "two"
    });
    drafts.write({
      key: first,
      text: ""
    });
    expect(drafts.text(first)).toBe("");
    expect(drafts.text(second)).toBe("two");
  });

  it("starts empty for a step rewritten about changed code", () => {
    const drafts = memoryDrafts();
    drafts.write({
      key: keyOf({
        step: "1",
        code: "a"
      }),
      text: "about the old code"
    });
    expect(drafts.text(keyOf({ step: "1" }))).toBe("");
    expect(
      drafts.text(
        keyOf({
          step: "1",
          code: "b"
        })
      )
    ).toBe("");
  });

  it("moves what was typed before the code was known onto it", () => {
    const drafts = memoryDrafts();
    drafts.write({
      key: keyOf({ step: "1" }),
      text: "early"
    });
    expect(
      drafts.text(
        keyOf({
          step: "1",
          code: "a"
        })
      )
    ).toBe("early");
    expect(drafts.saved()).toHaveLength(1);
    expect(drafts.text(keyOf({ step: "1" }))).toBe("");
  });

  it("keeps each draft's caret", () => {
    const drafts = memoryDrafts();
    const key = keyOf({
      step: "1",
      code: "a"
    });
    const selection = {
      selectionStart: 1,
      selectionEnd: 2
    };
    drafts.select({
      key,
      selection
    });
    expect(drafts.saved()).toHaveLength(0);
    drafts.write({
      key,
      text: "abc"
    });
    drafts.select({
      key,
      selection
    });
    drafts.write({
      key,
      text: "abcd"
    });
    expect(drafts.selection(key)).toEqual(selection);
    expect(
      drafts.selection(
        keyOf({
          step: "2",
          code: "a"
        })
      )
    ).toBeUndefined();
  });

  it("drops the draft left untouched longest when full", () => {
    const drafts = memoryDrafts();
    for (let index = 0; index <= MAX_REPLY_DRAFTS; index++) {
      drafts.write({
        key: keyOf({
          step: `${index}`,
          code: "a"
        }),
        text: "x"
      });
    }
    expect(drafts.saved()).toHaveLength(MAX_REPLY_DRAFTS);
    expect(
      drafts.text(
        keyOf({
          step: "0",
          code: "a"
        })
      )
    ).toBe("");
  });
});
