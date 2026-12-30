import { describe, expect, it } from "vitest";

import { createAgentCatalog } from "@/shared/src/host/agent-catalog.ts";
import { brand } from "@/shared/src/index.ts";
import type { ReliedPath, TurnId } from "@/shared/src/index.ts";
import { EMPTY_SNAPSHOT } from "@/shared/src/session/index.ts";

import { chatViewOf } from "./view-builders.ts";
import type { ChatChoices } from "./view-builders.ts";

const agentCatalog = createAgentCatalog({
  listed: () => [],
  defaultOf: () => undefined
});

const baseChoices: ChatChoices = {
  choice: {
    kind: "auto"
  },
  modelOf: () => undefined,
  effortOf: () => undefined,
  baseUrlOf: () => undefined,
  recents: [],
  isMicEnabled: false,
  canAddAgent: false,
  canManageModels: false,
  isAutoRegenerate: false,
  padeStatus: null,
  staleFrom: undefined
};

function view(choices: ChatChoices) {
  return chatViewOf({
    snapshot: EMPTY_SNAPSHOT,
    choices,
    catalog: agentCatalog
  });
}

describe("chatViewOf staleFrom", () => {
  it("carries the earliest stale step when there is one", () => {
    const staleFrom = {
      turn: brand<TurnId>(2),
      step: 1,
      changed: [brand<ReliedPath>("a.ts")]
    };
    expect(
      view({
        ...baseChoices,
        staleFrom
      }).staleFrom
    ).toEqual(staleFrom);
  });

  it("leaves the field out when nothing is stale", () => {
    expect("staleFrom" in view(baseChoices)).toBe(false);
  });
});
