import { describe, expect, it } from "vitest";

import { acpAgentId, acpAgentName } from "@/shared/src/agent-contract.ts";

import { withoutDuplicates } from "./agent-sources.ts";

function acp(name: string) {
  const known = acpAgentName(name);
  if (known === undefined) {
    throw new Error(name);
  }

  return acpAgentId(known);
}

describe("withoutDuplicates", () => {
  it("drops the ACP agents that name an installed tool again, whatever their case", () => {
    const agents = [acp("OpenCode"), acp("Codex (JetBrains)"), acp("Claude Agent (JetBrains)")];

    expect(
      withoutDuplicates({
        acp: agents,
        tools: ["opencode", "codex"]
      })
    ).toEqual([acp("Claude Agent (JetBrains)")]);
  });
});
