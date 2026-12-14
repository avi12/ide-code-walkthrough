import { describe, expect, it } from "vitest";

import { CHAT_PICKER_KEYS, chatPicker } from "./chat-picker.ts";
import type { PickerModel } from "./chat-picker.ts";

function model({ id, vendor = "copilot", name = id }: { id: string; vendor?: string; name?: string }) {
  return {
    vendor,
    vendorName: vendor,
    id,
    name
  } satisfies PickerModel;
}

function cached({ id, ...metadata }: { id: string; isUserSelectable?: boolean; targetChatSessionType?: string }) {
  return {
    identifier: `copilot/${id}`,
    metadata: {
      vendor: "copilot",
      id,
      ...metadata
    }
  };
}

const STORAGE: Readonly<Record<string, unknown>> = {
  [CHAT_PICKER_KEYS.MODELS]: [
    cached({
      id: "internal",
      isUserSelectable: false
    }),
    cached({
      id: "session",
      targetChatSessionType: "cli"
    })
  ],
  [CHAT_PICKER_KEYS.VISIBILITY]: {
    hiddenModels: ["copilot/hidden", "copilot/auto"]
  },
  [CHAT_PICKER_KEYS.PINNED]: ["copilot/pinned"]
};

const picker = chatPicker(key => JSON.stringify(STORAGE[key]));

describe("chatPicker", () => {
  it("leaves out what the Chat picker does: internal, session-only, hidden and tool-less models", () => {
    const models = ["gpt", "internal", "session", "hidden", "auto"].map(id => model({ id }));
    const toolLess = {
      ...model({ id: "plain" }),
      capabilities: {
        supportsToolCalling: false
      }
    };

    expect([...models, toolLess].filter(entry => picker.isShown(entry)).map(entry => entry.id)).toEqual([
      "gpt",
      "auto"
    ]);
  });

  it("orders Copilot first, pinned models before the rest, and the higher version first", () => {
    const models = [
      model({
        id: "other",
        vendor: "anthropic"
      }),
      model({
        id: "old",
        name: "GPT-5"
      }),
      model({
        id: "new",
        name: "GPT-5.10"
      }),
      model({ id: "pinned" })
    ];

    expect(models.toSorted((first, second) => picker.compare(first, second)).map(entry => entry.id)).toEqual([
      "pinned",
      "new",
      "old",
      "other"
    ]);
  });

  it("shows every model when the storage cannot be read", () => {
    expect(chatPicker(() => undefined).isShown(model({ id: "internal" }))).toBe(true);
  });
});
